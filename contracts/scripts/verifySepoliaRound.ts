import { ethers, network } from "hardhat";
import * as fs from "node:fs";
import * as path from "node:path";

/**
 * End-to-end live Sepolia verification script for DodMono X.
 * Runs a real confidential solo round on the deployed contracts:
 *   1. startSoloMatch(15000) -> ERC-7984 cDOD bankroll + private Secret Mission
 *   2. rollEncryptedDice(matchId) -> on-chain FHE.randEuint8() dice handles
 *   3. openConfidentialMysteryBox(matchId) -> provable 5%/15%/30%/50% odds, private ERC-7984 mint
 *   4. drawMysteryVaultCard(matchId) -> owner-only ACL private Mystery Vault hand
 */
async function main() {
  const [signer] = await ethers.getSigners();
  const chainId = Number((await ethers.provider.getNetwork()).chainId);
  const manifestPath = path.resolve(__dirname, "../../packages/fhe/src/deployments.sepolia.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as {
    ConfidentialDodToken: string;
    DodMonoConfidentialArena: string;
  };

  if (
    !manifest.DodMonoConfidentialArena ||
    manifest.DodMonoConfidentialArena === ethers.ZeroAddress
  ) {
    throw new Error("Contracts are not deployed yet. Run `npm run contracts:deploy:sepolia` first.");
  }

  console.log(`\nVerifying live end-to-end round on ${network.name} (chainId ${chainId})`);
  console.log(`Player: ${signer.address}`);
  console.log(`Token : ${manifest.ConfidentialDodToken}`);
  console.log(`Arena : ${manifest.DodMonoConfidentialArena}\n`);

  const arena = await ethers.getContractAt(
    "DodMonoConfidentialArena",
    manifest.DodMonoConfidentialArena,
    signer
  );
  const token = await ethers.getContractAt(
    "ConfidentialDodToken",
    manifest.ConfidentialDodToken,
    signer
  );

  const explorer = chainId === 11155111 ? "https://sepolia.etherscan.io/tx/" : "";
  const latestBlock = await ethers.provider.getBlock("latest");
  const baseFee = latestBlock?.baseFeePerGas ?? 0n;
  const txOverrides =
    chainId === 11155111
      ? {
          maxFeePerGas: baseFee * 2n + ethers.parseUnits("0.2", "gwei"),
          maxPriorityFeePerGas: ethers.parseUnits("0.05", "gwei"),
        }
      : {};

  const txMatch = await arena.startSoloMatch(15_000n, { ...txOverrides, gasLimit: 1_500_000n });
  const rcptMatch = await txMatch.wait();
  const matchId = (await arena.nextMatchId()) - 1n;
  console.log(`1. startSoloMatch(15000) -> matchId #${matchId}`);
  console.log(`   tx: ${explorer}${rcptMatch?.hash}`);

  const txDice = await arena.rollEncryptedDice(matchId, { ...txOverrides, gasLimit: 1_500_000n });
  const rcptDice = await txDice.wait();
  console.log(`2. rollEncryptedDice(#${matchId}) -> FHE.randEuint8() generated`);
  console.log(`   tx: ${explorer}${rcptDice?.hash}`);

  const txBox = await arena.openConfidentialMysteryBox(matchId, { ...txOverrides, gasLimit: 3_000_000n });
  const rcptBox = await txBox.wait();
  console.log(`3. openConfidentialMysteryBox(#${matchId}) -> provable odds, private ERC-7984 payout`);
  console.log(`   tx: ${explorer}${rcptBox?.hash}`);

  const txCard = await arena.drawMysteryVaultCard(matchId, { ...txOverrides, gasLimit: 1_200_000n });
  const rcptCard = await txCard.wait();
  console.log(`4. drawMysteryVaultCard(#${matchId}) -> private owner-ACL card dealt`);
  console.log(`   tx: ${explorer}${rcptCard?.hash}`);

  const balHandle = await token.confidentialBalanceOf(signer.address);
  console.log(`\nEncrypted ERC-7984 cDOD balance handle: ${balHandle}`);
  console.log("End-to-end confidential round verified on-chain!\n");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
