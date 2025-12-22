import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface NFTRevealData {
  id: string;
  name: string;
  encryptedValue: number;
  publicValue1: number;
  publicValue2: number;
  description: string;
  creator: string;
  timestamp: number;
  isVerified: boolean;
  decryptedValue: number;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [reveals, setReveals] = useState<NFTRevealData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingReveal, setCreatingReveal] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending", 
    message: "" 
  });
  const [newRevealData, setNewRevealData] = useState({ name: "", value: "", description: "" });
  const [selectedReveal, setSelectedReveal] = useState<NFTRevealData | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [showConnectPrompt, setShowConnectPrompt] = useState(false);
  const [stats, setStats] = useState({ total: 0, verified: 0, averageValue: 0 });
  const [flowStep, setFlowStep] = useState(0);

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting} = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) return;
      if (isInitialized) return;
      if (fhevmInitializing) return;
      try {
        setFhevmInitializing(true);
        await initialize();
      } catch (error) {
        console.error('Failed to initialize FHEVM:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed." 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };
    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };
    loadDataAndContract();
  }, [isConnected]);

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        setReveals([]);
        return;
      }
      const businessIds = await contract.getAllBusinessIds();
      const revealsList: NFTRevealData[] = [];
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          revealsList.push({
            id: businessId,
            name: businessData.name,
            encryptedValue: 0,
            publicValue1: Number(businessData.publicValue1) || 0,
            publicValue2: Number(businessData.publicValue2) || 0,
            description: businessData.description,
            creator: businessData.creator,
            timestamp: Number(businessData.timestamp),
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0
          });
        } catch (e) {
          console.error('Error loading business data:', e);
        }
      }
      setReveals(revealsList);
      calculateStats(revealsList);
    } catch (e) {
      console.error('Failed to load data from blockchain:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load data" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setReveals([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const calculateStats = (data: NFTRevealData[]) => {
    const total = data.length;
    const verified = data.filter(item => item.isVerified).length;
    const average = total > 0 ? data.reduce((sum, item) => sum + item.publicValue1, 0) / total : 0;
    setStats({ total, verified, averageValue: average });
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to create" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    if (!isInitialized || fhevmInitializing) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM initializing" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    setShowCreateModal(true);
  };

  const createReveal = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    setCreatingReveal(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating with FHE..." });
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("No contract");
      const value = parseInt(newRevealData.value) || 0;
      const businessId = `nft-${Date.now()}`;
      const encryptedResult = await encrypt(contractAddress, address, value);
      const tx = await contract.createBusinessData(
        businessId,
        newRevealData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        Math.floor(Math.random() * 100),
        Math.floor(Math.random() * 100),
        newRevealData.description
      );
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting..." });
      await tx.wait();
      setTransactionStatus({ visible: true, status: "success", message: "Created!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      await loadData();
      setShowCreateModal(false);
      setNewRevealData({ name: "", value: "", description: "" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Submission failed";
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingReveal(false); 
    }
  };

  const handleDecryptClick = async (businessId: string) => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to decrypt" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    return await decryptData(businessId);
  };

  const decryptData = async (businessId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    setIsDecrypting(true);
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      const businessData = await contractRead.getBusinessData(businessId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        return storedValue;
      }
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      const encryptedValueHandle = await contractRead.getEncryptedValue(businessId);
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(businessId, abiEncodedClearValues, decryptionProof)
      );
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying..." });
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      await loadData();
      setTransactionStatus({ visible: true, status: "success", message: "Decrypted!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      return Number(clearValue);
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        await loadData();
        return null;
      }
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    } finally { 
      setIsDecrypting(false); 
    }
  };

  const handleCheckAvailable = async () => {
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      const available = await contract.isAvailable();
      if (available) {
        setTransactionStatus({ visible: true, status: "success", message: "Contract is available" });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const renderFlowChart = () => {
    const steps = [
      { title: "Encrypt", desc: "Generate encrypted seed" },
      { title: "Commit", desc: "Store on-chain" },
      { title: "Reveal", desc: "Decrypt with proof" },
      { title: "Verify", desc: "On-chain verification" }
    ];
    return (
      <div className="flow-chart">
        {steps.map((step, index) => (
          <div 
            key={index} 
            className={`flow-step ${flowStep >= index ? 'active' : ''}`}
            onMouseEnter={() => setFlowStep(index)}
          >
            <div className="step-number">{index + 1}</div>
            <div className="step-content">
              <h4>{step.title}</h4>
              <p>{step.desc}</p>
            </div>
          </div>
        ))}
      </div>
    );
  };

  const renderStats = () => {
    return (
      <div className="stats-panel">
        <div className="stat-item">
          <div className="stat-value">{stats.total}</div>
          <div className="stat-label">Total Reveals</div>
        </div>
        <div className="stat-item">
          <div className="stat-value">{stats.verified}</div>
          <div className="stat-label">Verified</div>
        </div>
        <div className="stat-item">
          <div className="stat-value">{stats.averageValue.toFixed(1)}</div>
          <div className="stat-label">Avg Value</div>
        </div>
      </div>
    );
  };

  if (loading) return (
    <div className="loading-screen">
      <div className="fluid-spinner"></div>
      <p>Loading Ghost NFT Reveal...</p>
    </div>
  );

  return (
    <div className="app-container">
      <div className="fluid-background"></div>
      <header className="app-header">
        <div className="logo">
          <h1>Ghost NFT Reveal</h1>
          <p>FHE Privacy Protocol</p>
        </div>
        <div className="header-actions">
          <button 
            onClick={handleCheckAvailable} 
            className="action-btn"
          >
            Check Contract
          </button>
          <button 
            onClick={handleCreateClick} 
            className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
          >
            + New Reveal
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      <div className="center-radial">
        <div className="main-content">
          <div className="content-section">
            <h2>FHE Encrypted NFT Reveal</h2>
            {renderFlowChart()}
            {renderStats()}
            
            <div className="data-section">
              <div className="section-header">
                <h3>NFT Reveal Records</h3>
                <button 
                  onClick={loadData} 
                  className="refresh-btn" 
                  disabled={isRefreshing}
                >
                  {isRefreshing ? "Refreshing..." : "Refresh"}
                </button>
              </div>
              
              <div className="reveals-list">
                {reveals.length === 0 ? (
                  <div className="empty-state">
                    <p>No reveals found</p>
                    <button 
                      className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
                      onClick={handleCreateClick}
                    >
                      {!isConnected ? "Connect Wallet" : "Create First"}
                    </button>
                  </div>
                ) : reveals.map((reveal, index) => (
                  <div 
                    className={`reveal-item ${selectedReveal?.id === reveal.id ? "selected" : ""} ${reveal.isVerified ? "verified" : ""}`} 
                    key={index}
                    onClick={() => setSelectedReveal(reveal)}
                  >
                    <div className="reveal-title">{reveal.name}</div>
                    <div className="reveal-meta">
                      <span>Public1: {reveal.publicValue1}</span>
                      <span>Public2: {reveal.publicValue2}</span>
                    </div>
                    <div className="reveal-status">
                      {reveal.isVerified ? "✅ Verified" : "🔒 Encrypted"}
                    </div>
                    <div className="reveal-creator">By: {reveal.creator.substring(0, 6)}...</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
      
      {showCreateModal && (
        <div className="modal-overlay">
          <div className="create-modal">
            <div className="modal-header">
              <h2>New NFT Reveal</h2>
              <button onClick={() => setShowCreateModal(false)} className="close-modal">&times;</button>
            </div>
            <div className="modal-body">
              <div className="form-group">
                <label>NFT Name *</label>
                <input 
                  type="text" 
                  value={newRevealData.name} 
                  onChange={(e) => setNewRevealData({...newRevealData, name: e.target.value})} 
                  placeholder="Enter name..." 
                />
              </div>
              <div className="form-group">
                <label>Encrypted Value (Integer) *</label>
                <input 
                  type="number" 
                  value={newRevealData.value} 
                  onChange={(e) => setNewRevealData({...newRevealData, value: e.target.value})} 
                  placeholder="Enter value..." 
                />
              </div>
              <div className="form-group">
                <label>Description</label>
                <input 
                  type="text" 
                  value={newRevealData.description} 
                  onChange={(e) => setNewRevealData({...newRevealData, description: e.target.value})} 
                  placeholder="Enter description..." 
                />
              </div>
            </div>
            <div className="modal-footer">
              <button onClick={() => setShowCreateModal(false)} className="cancel-btn">Cancel</button>
              <button 
                onClick={createReveal} 
                disabled={creatingReveal || isEncrypting || !newRevealData.name || !newRevealData.value} 
                className="submit-btn"
              >
                {creatingReveal || isEncrypting ? "Encrypting..." : "Create"}
              </button>
            </div>
          </div>
        </div>
      )}
      
      {selectedReveal && (
        <div className="modal-overlay">
          <div className="detail-modal">
            <div className="modal-header">
              <h2>NFT Details</h2>
              <button onClick={() => setSelectedReveal(null)} className="close-modal">&times;</button>
            </div>
            <div className="modal-body">
              <div className="info-grid">
                <div className="info-item">
                  <span>Name:</span>
                  <strong>{selectedReveal.name}</strong>
                </div>
                <div className="info-item">
                  <span>Creator:</span>
                  <strong>{selectedReveal.creator.substring(0, 6)}...{selectedReveal.creator.substring(38)}</strong>
                </div>
                <div className="info-item">
                  <span>Created:</span>
                  <strong>{new Date(selectedReveal.timestamp * 1000).toLocaleDateString()}</strong>
                </div>
                <div className="info-item">
                  <span>Public Value 1:</span>
                  <strong>{selectedReveal.publicValue1}</strong>
                </div>
                <div className="info-item">
                  <span>Public Value 2:</span>
                  <strong>{selectedReveal.publicValue2}</strong>
                </div>
                <div className="info-item">
                  <span>Description:</span>
                  <strong>{selectedReveal.description}</strong>
                </div>
              </div>
              
              <div className="encrypted-section">
                <h3>Encrypted Data</h3>
                <div className="data-row">
                  <div className="data-label">Encrypted Value:</div>
                  <div className="data-value">
                    {selectedReveal.isVerified ? 
                      `${selectedReveal.decryptedValue} (Verified)` : 
                      "🔒 FHE Encrypted"
                    }
                  </div>
                  {!isConnected ? (
                    <button className="decrypt-btn disabled">Connect Wallet</button>
                  ) : !isInitialized ? (
                    <button className="decrypt-btn disabled">Initializing...</button>
                  ) : (
                    <button 
                      className={`decrypt-btn ${selectedReveal.isVerified ? 'verified' : ''}`}
                      onClick={() => handleDecryptClick(selectedReveal.id)} 
                      disabled={isDecrypting}
                    >
                      {isDecrypting ? "Decrypting..." : selectedReveal.isVerified ? "Verified" : "Decrypt"}
                    </button>
                  )}
                </div>
              </div>
            </div>
            <div className="modal-footer">
              <button onClick={() => setSelectedReveal(null)} className="close-btn">Close</button>
            </div>
          </div>
        </div>
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="fluid-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;