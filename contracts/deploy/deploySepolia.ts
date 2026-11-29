import { ethers, network } from "hardhat";
import * as fs from "node:fs";
import * as path from "node:path";

async function main() {
  const [deployer] = await ethers.getSigners();
  console.log(`\n[DodMono X — Zama FHEVM] Deploying to network: ${network.name} (chainId=${network.config.chainId})`);
  console.log(`Deployer: ${deployer.address}`);

  const balance = await ethers.provider.getBalance(deployer.address);
  console.log(`Balance:  ${ethers.formatEther(balance)} ETH\n`);

  const latestBlock = await ethers.provider.getBlock("latest");
  const baseFee = latestBlock?.baseFeePerGas ?? 0n;
  const minPriority = ethers.parseUnits("0.05", "gwei");
  const maxFee = baseFee * 2n + ethers.parseUnits("0.2", "gwei");
  const txOverrides =
    network.name === "sepolia"
      ? { maxFeePerGas: maxFee, maxPriorityFeePerGas: minPriority }
      : {};

  // 1. Deploy (or reuse) ConfidentialDodToken (ERC-7984 cDOD)
  let tokenAddress = (process.env.EXISTING_CDOD_TOKEN_ADDRESS || "").trim();
  let token;
  if (tokenAddress && ethers.isAddress(tokenAddress)) {
    const code = await ethers.provider.getCode(tokenAddress);
    if (code && code !== "0x") {
      console.log(`Reusing deployed ConfidentialDodToken (ERC-7984 cDOD): ${tokenAddress}`);
      token = await ethers.getContractAt("ConfidentialDodToken", tokenAddress, deployer);
    } else {
      tokenAddress = "";
    }
  }
  if (!tokenAddress) {
    const TokenFactory = await ethers.getContractFactory("ConfidentialDodToken");
    token = await TokenFactory.deploy(deployer.address, txOverrides);
    await token.waitForDeployment();
    tokenAddress = await token.getAddress();
    console.log(`ConfidentialDodToken (ERC-7984 cDOD): ${tokenAddress}`);
  }

  // 2. Deploy DodMonoConfidentialArena (ZamaEthereumConfig)
  const ArenaFactory = await ethers.getContractFactory("DodMonoConfidentialArena");
  const arena = await ArenaFactory.deploy(tokenAddress, txOverrides);
  await arena.waitForDeployment();
  const arenaAddress = await arena.getAddress();
  console.log(`DodMonoConfidentialArena:             ${arenaAddress}`);

  // 3. Wire Arena as authorized minter/controller on ConfidentialDodToken
  const setArenaTx = await token!.setArena(arenaAddress, txOverrides);
  await setArenaTx.wait();
  console.log(`Wired cDOD.setArena(${arenaAddress}) [tx: ${setArenaTx.hash}]\n`);

  // 4. Write deployment manifest for @dodmono/fhe & frontend consumption
  if (network.name === "sepolia") {
    const manifestPath = path.resolve(__dirname, "../../packages/fhe/src/deployments.sepolia.json");
    const manifest = {
      network: "sepolia",
      chainId: 11155111,
      deployedAt: new Date().toISOString(),
      deployer: deployer.address,
      ConfidentialDodToken: tokenAddress,
      DodMonoConfidentialArena: arenaAddress,
      zamaInfra: {
        acl: "0xf0Ffdc93b7E186bC2f8CB3dAA75D86d1930A433D",
        fhevmExecutor: "0x92C920834Ec8941d2C77D188936E1f7A6f49c127",
        kmsVerifier: "0xbE0E383937d564D7FF0BC3b46c51f0bF8d5C311A",
        relayerUrl: "https://relayer.testnet.zama.org",
      },
    };
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n", "utf8");
    console.log(`Updated frontend deployment manifest: ${manifestPath}`);
    console.log(`\nEtherscan Links:`);
    console.log(`  cDOD:  https://sepolia.etherscan.io/address/${tokenAddress}`);
    console.log(`  Arena: https://sepolia.etherscan.io/address/${arenaAddress}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
