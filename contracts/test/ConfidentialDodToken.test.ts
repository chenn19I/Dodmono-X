import { expect } from "chai";
import { ethers, fhevm } from "hardhat";
import { FhevmType } from "@fhevm/hardhat-plugin";
import type { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";

describe("ConfidentialDodToken (ERC-7984 cDOD)", function () {
  let owner: HardhatEthersSigner;
  let alice: HardhatEthersSigner;
  let bob: HardhatEthersSigner;
  let token: any;
  let tokenAddress: string;

  beforeEach(async function () {
    [owner, alice, bob] = await ethers.getSigners();
    const Factory = await ethers.getContractFactory("ConfidentialDodToken");
    token = await Factory.deploy(owner.address);
    await token.waitForDeployment();
    tokenAddress = await token.getAddress();
  });

  it("exposes ERC-7984 metadata with integer Monopoly banknote decimals (0)", async function () {
    expect(await token.name()).to.equal("Confidential DodDollar");
    expect(await token.symbol()).to.equal("cDOD");
    expect(await token.decimals()).to.equal(0);
  });

  it("mints 15,000 encrypted cDOD via faucetMint and enforces strict ACL isolation", async function () {
    await (await token.connect(alice).faucetMint()).wait();

    const encBalance = await token.confidentialBalanceOf(alice.address);
    expect(encBalance).to.not.equal(ethers.ZeroHash);

    // Owner (Alice) can decrypt her own ERC-7984 balance via EIP-712 userDecrypt
    const clearAlice = await fhevm.userDecryptEuint(
      FhevmType.euint64,
      encBalance,
      tokenAddress,
      alice
    );
    expect(clearAlice).to.equal(15_000n);

    // Unauthorized rival (Bob) MUST be denied ACL decryption on Alice's balance
    let bobDenied = false;
    try {
      await fhevm.userDecryptEuint(FhevmType.euint64, encBalance, tokenAddress, bob);
    } catch {
      bobDenied = true;
    }
    expect(bobDenied).to.equal(true);
  });

  it("enforces faucet cooldown to prevent spam minting", async function () {
    await (await token.connect(alice).faucetMint()).wait();
    await expect(token.connect(alice).faucetMint()).to.be.revertedWithCustomError(
      token,
      "FaucetCooldownActive"
    );
  });

  it("executes encrypted peer-to-peer confidentialTransfer without leaking amounts", async function () {
    await (await token.connect(alice).faucetMint()).wait();

    const encrypted = await fhevm
      .createEncryptedInput(tokenAddress, alice.address)
      .add64(2_750)
      .encrypt();

    await (
      await token
        .connect(alice)
        ["confidentialTransfer(address,bytes32,bytes)"](
          bob.address,
          encrypted.handles[0],
          encrypted.inputProof
        )
    ).wait();

    const clearAlice = await fhevm.userDecryptEuint(
      FhevmType.euint64,
      await token.confidentialBalanceOf(alice.address),
      tokenAddress,
      alice
    );
    const clearBob = await fhevm.userDecryptEuint(
      FhevmType.euint64,
      await token.confidentialBalanceOf(bob.address),
      tokenAddress,
      bob
    );

    expect(clearAlice).to.equal(12_250n);
    expect(clearBob).to.equal(2_750n);
  });

  it("restricts arena-only mint and bid-clamping functions to bound arena contract", async function () {
    await expect(token.connect(bob).setArena.staticCall(bob.address)).to.be.revertedWithCustomError(
      token,
      "OwnableUnauthorizedAccount"
    );
    await expect(
      token.connect(bob).mintMatchBankroll.staticCall(bob.address, 5000)
    ).to.be.revertedWithCustomError(token, "OnlyArena");
  });
});
