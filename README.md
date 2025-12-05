# PredictaCrypt: A Private Prediction Market 

PredictaCrypt leverages **Zama's Fully Homomorphic Encryption technology** to create a groundbreaking private prediction market where users can bet on future events without revealing their predictions or staked amounts until outcomes are disclosed. Designed to empower users with confidentiality and fair market dynamics, PredictaCrypt stands at the forefront of decentralized finance (DeFi) and infrastructure innovation.

## Understanding the Problem

In traditional prediction markets, user privacy is often compromised. Participants' predictions and bet amounts are visible to others, which can lead to biased judgments based on larger players' bets or market sentiment. This lack of confidentiality can dampen user engagement and skew the fairness of the market. Users need a solution that allows them to express their predictions freely without risk of manipulation or exposure.

## How FHE Addresses the Challenge

**Fully Homomorphic Encryption (FHE)** provides a secure way to handle sensitive data without revealing it. In the context of PredictaCrypt, FHE enables the processing of encrypted data, such as predictions and bet amounts, in such a way that the actual data remains hidden until the result is revealed. This is accomplished through **Zama's open-source libraries**, like **Concrete**, **TFHE-rs**, and the **zama-fhe SDK**, which empower developers to integrate robust cryptographic functionalities into their applications.

By utilizing Zama's FHE, PredictaCrypt protects users' data, ensuring that neither their predictions nor their financial stakes are disclosed to other participants prior to the resolution of bets. This innovation fosters a more equitable environment where decisions are based solely on data and event outcomes rather than market speculation or the influence of whale actions.

## Core Functionalities

PredictaCrypt includes several core features that enhance user experience and operational efficiency:

- **Confidential Betting:** Users can place bets without revealing their predictions or stake amounts, ensuring total privacy.
- **Dynamic Odds Calculation:** Market odds are derived from encrypted order book data, preventing market manipulation by large players.
- **Event-Driven Platform:** Users can participate in various prediction events, ranging from sports to political outcomes.
- **Sleek Event Cards:** Users can easily navigate events and their respective odds through visually appealing event cards and trend graphs.

## Technology Stack

PredictaCrypt is built using a diverse array of technologies that facilitate secure and efficient performance:

- Zama FHE SDK (Concrete, TFHE-rs)
- Ethereum Smart Contracts (Solidity)
- Node.js
- Hardhat or Foundry for development and testing
- React for front end (if applicable)

## Directory Structure

The project's directory structure is organized as follows:

```
PredictaCrypt/
│
├── contracts/
│   └── PredictaCrypt.sol
│
├── scripts/
│   ├── deploy.js
│   └── interact.js
│
├── test/
│   ├── PredictaCrypt.test.js
│   └── utils.test.js
│
├── package.json
└── hardhat.config.js
```

## Installation Instructions

To set up PredictaCrypt locally, follow these steps:

1. Ensure you have **Node.js** installed. You can download it from the official Node.js website.
2. Install a development environment like **Hardhat** or **Foundry**.
3. Open your terminal and navigate to the project directory.
4. Run the following command to fetch the required dependencies, including Zama's FHE libraries:

   ```bash
   npm install
   ```

**Important:** Do not use `git clone` or any repository URLs to download the project files.

## Build & Run Guide

Once the installation is complete, you can build and run the project using the following commands:

1. To compile your contracts, execute:

   ```bash
   npx hardhat compile
   ```

2. To run tests and ensure everything is functional:

   ```bash
   npx hardhat test
   ```

3. To deploy your contracts to the local or test network:

   ```bash
   npx hardhat run scripts/deploy.js --network localhost
   ```

## Example Interaction

Here's a simple interaction demonstrating how to place a bet using the smart contract:

```javascript
async function placeBet(amount, prediction) {
    const PredictaCrypt = await ethers.getContractFactory("PredictaCrypt");
    const predictaCrypt = await PredictaCrypt.deploy();
    await predictaCrypt.deployed();
    
    const tx = await predictaCrypt.placeBet(amount, prediction, {
        value: ethers.utils.parseEther(amount.toString())
    });
    await tx.wait();
    console.log(`Bet of ${amount} placed on prediction: ${prediction}`);
}
```

This code snippet illustrates how to interact with the `PredictaCrypt` contract to place a bet securely.

## Acknowledgements

**Powered by Zama** - A huge thank you to the Zama team for their pioneering work in Fully Homomorphic Encryption and for providing the open-source tools necessary for building confidential blockchain applications. Your contributions empower developers to create solutions that prioritize user privacy and security. 

Join us in this innovative journey towards a more private and equitable prediction market experience! 🚀