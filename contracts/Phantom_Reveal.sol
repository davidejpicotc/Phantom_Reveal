pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract PhantomReveal is ZamaEthereumConfig {
    
    // Struct to store NFT reveal data
    struct NFTData {
        string name;                    
        euint32 encryptedSeed;          
        uint256 revealTime;             
        string description;             
        address creator;                
        uint256 timestamp;              
        uint32 decryptedSeed;           
        bool isRevealed;                
    }
    
    // Mapping to store NFT data by ID
    mapping(string => NFTData) public nftData;
    
    // Array to store all NFT IDs
    string[] public nftIds;
    
    // Events for NFT creation and reveal
    event NFTCreated(string indexed nftId, address indexed creator);
    event NFTRevealed(string indexed nftId, uint32 decryptedSeed);
    
    constructor() ZamaEthereumConfig() {
    }
    
    // Function to create a new NFT with encrypted seed
    function createNFT(
        string calldata nftId,
        string calldata name,
        externalEuint32 encryptedSeed,
        bytes calldata inputProof,
        uint256 revealTime,
        string calldata description
    ) external {
        require(bytes(nftData[nftId].name).length == 0, "NFT already exists");
        
        require(FHE.isInitialized(FHE.fromExternal(encryptedSeed, inputProof)), "Invalid encrypted seed");
        
        nftData[nftId] = NFTData({
            name: name,
            encryptedSeed: FHE.fromExternal(encryptedSeed, inputProof),
            revealTime: revealTime,
            description: description,
            creator: msg.sender,
            timestamp: block.timestamp,
            decryptedSeed: 0,
            isRevealed: false
        });
        
        FHE.allowThis(nftData[nftId].encryptedSeed);
        FHE.makePubliclyDecryptable(nftData[nftId].encryptedSeed);
        
        nftIds.push(nftId);
        
        emit NFTCreated(nftId, msg.sender);
    }
    
    // Function to reveal the NFT seed after the reveal time
    function revealNFT(
        string calldata nftId, 
        bytes memory abiEncodedClearSeed,
        bytes memory decryptionProof
    ) external {
        require(bytes(nftData[nftId].name).length > 0, "NFT does not exist");
        require(!nftData[nftId].isRevealed, "NFT already revealed");
        require(block.timestamp >= nftData[nftId].revealTime, "Reveal time not reached");
        
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(nftData[nftId].encryptedSeed);
        
        FHE.checkSignatures(cts, abiEncodedClearSeed, decryptionProof);
        
        uint32 decodedSeed = abi.decode(abiEncodedClearSeed, (uint32));
        
        nftData[nftId].decryptedSeed = decodedSeed;
        nftData[nftId].isRevealed = true;
        
        emit NFTRevealed(nftId, decodedSeed);
    }
    
    // Function to get the encrypted seed of an NFT
    function getEncryptedSeed(string calldata nftId) external view returns (euint32) {
        require(bytes(nftData[nftId].name).length > 0, "NFT does not exist");
        return nftData[nftId].encryptedSeed;
    }
    
    // Function to get the details of an NFT
    function getNFTData(string calldata nftId) external view returns (
        string memory name,
        uint256 revealTime,
        string memory description,
        address creator,
        uint256 timestamp,
        bool isRevealed,
        uint32 decryptedSeed
    ) {
        require(bytes(nftData[nftId].name).length > 0, "NFT does not exist");
        NFTData storage data = nftData[nftId];
        
        return (
            data.name,
            data.revealTime,
            data.description,
            data.creator,
            data.timestamp,
            data.isRevealed,
            data.decryptedSeed
        );
    }
    
    // Function to get all NFT IDs
    function getAllNFTIds() external view returns (string[] memory) {
        return nftIds;
    }
    
    // Function to check if the contract is available
    function isAvailable() public pure returns (bool) {
        return true;
    }
}