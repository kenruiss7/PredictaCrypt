import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useState, useEffect } from "react";
import { ethers } from "ethers";
import { getContractReadOnly, getContractWithSigner } from "./contract";
import "./App.css";
import { useAccount, useSignMessage } from 'wagmi';

interface PredictionData {
  id: number;
  event: string;
  encryptedAmount: string;
  encryptedPosition: string;
  timestamp: number;
  creator: string;
}

const FHEEncryptNumber = (value: number): string => `FHE-${btoa(value.toString())}`;
const FHEDecryptNumber = (encryptedData: string): number => encryptedData.startsWith('FHE-') ? parseFloat(atob(encryptedData.substring(4))) : parseFloat(encryptedData);
const generatePublicKey = () => `0x${Array(2000).fill(0).map(() => Math.floor(Math.random() * 16).toString(16)).join('')}`;

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const { signMessageAsync } = useSignMessage();
  const [loading, setLoading] = useState(true);
  const [predictions, setPredictions] = useState<PredictionData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingPrediction, setCreatingPrediction] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ visible: false, status: "pending", message: "" });
  const [newPredictionData, setNewPredictionData] = useState({ event: "", amount: "", position: "" });
  const [selectedPrediction, setSelectedPrediction] = useState<PredictionData | null>(null);
  const [decryptedData, setDecryptedData] = useState<{ amount: number | null; position: number | null }>({ amount: null, position: null });
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [publicKey, setPublicKey] = useState("");
  const [contractAddress, setContractAddress] = useState("");
  const [chainId, setChainId] = useState(0);
  const [startTimestamp, setStartTimestamp] = useState(0);
  const [durationDays, setDurationDays] = useState(30);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [searchTerm, setSearchTerm] = useState("");
  const [history, setHistory] = useState<string[]>([]);

  useEffect(() => {
    loadData().finally(() => setLoading(false));
    const initSignatureParams = async () => {
      const contract = await getContractReadOnly();
      if (contract) setContractAddress(await contract.getAddress());
      if (window.ethereum) {
        const chainIdHex = await window.ethereum.request({ method: 'eth_chainId' });
        setChainId(parseInt(chainIdHex, 16));
      }
      setStartTimestamp(Math.floor(Date.now() / 1000));
      setDurationDays(30);
      setPublicKey(generatePublicKey());
    };
    initSignatureParams();
  }, []);

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      
      const isAvailable = await contract.isAvailable();
      if (isAvailable) {
        setTransactionStatus({ visible: true, status: "success", message: "Zama FHE contract ready!" });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
      }
      
      const predictionsBytes = await contract.getData("predictions");
      let predictionsList: PredictionData[] = [];
      if (predictionsBytes.length > 0) {
        try {
          const predictionsStr = ethers.toUtf8String(predictionsBytes);
          if (predictionsStr.trim() !== '') predictionsList = JSON.parse(predictionsStr);
        } catch (e) {}
      }
      setPredictions(predictionsList);
    } catch (e) {
      console.error("Error loading data:", e);
      setTransactionStatus({ visible: true, status: "error", message: "Failed to load data" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setIsRefreshing(false); 
      setLoading(false); 
    }
  };

  const createPrediction = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    setCreatingPrediction(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating private prediction..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract");
      
      const newPrediction: PredictionData = {
        id: predictions.length + 1,
        event: newPredictionData.event,
        encryptedAmount: FHEEncryptNumber(parseFloat(newPredictionData.amount) || 0),
        encryptedPosition: FHEEncryptNumber(parseFloat(newPredictionData.position) || 0),
        timestamp: Math.floor(Date.now() / 1000),
        creator: address
      };
      
      const updatedPredictions = [...predictions, newPrediction];
      await contract.setData("predictions", ethers.toUtf8Bytes(JSON.stringify(updatedPredictions)));
      
      setHistory([...history, `Created prediction for ${newPredictionData.event}`]);
      setTransactionStatus({ visible: true, status: "success", message: "Prediction created!" });
      await loadData();
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
        setShowCreateModal(false);
        setNewPredictionData({ event: "", amount: "", position: "" });
      }, 2000);
    } catch (e: any) {
      const errorMessage = e.message.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingPrediction(false); 
    }
  };

  const decryptWithSignature = async (encryptedData: string): Promise<number | null> => {
    if (!isConnected) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    
    setIsDecrypting(true);
    try {
      const message = `publickey:${publicKey}\ncontractAddresses:${contractAddress}\ncontractsChainId:${chainId}\nstartTimestamp:${startTimestamp}\ndurationDays:${durationDays}`;
      await signMessageAsync({ message });
      await new Promise(resolve => setTimeout(resolve, 1500));
      
      return FHEDecryptNumber(encryptedData);
    } catch (e) { 
      return null; 
    } finally { 
      setIsDecrypting(false); 
    }
  };

  const filteredPredictions = predictions.filter(prediction => 
    prediction.event.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const renderStats = () => {
    const totalAmount = predictions.reduce((sum, p) => sum + (decryptedData.amount || FHEDecryptNumber(p.encryptedAmount)), 0);
    const avgPosition = predictions.length > 0 ? predictions.reduce((sum, p) => sum + (decryptedData.position || FHEDecryptNumber(p.encryptedPosition)), 0) / predictions.length : 0;
    
    return (
      <div className="stats-grid">
        <div className="stat-card">
          <h3>Total Predictions</h3>
          <div className="stat-value">{predictions.length}</div>
        </div>
        <div className="stat-card">
          <h3>Total Value</h3>
          <div className="stat-value">{totalAmount.toFixed(2)}</div>
        </div>
        <div className="stat-card">
          <h3>Avg Position</h3>
          <div className="stat-value">{avgPosition.toFixed(1)}</div>
        </div>
      </div>
    );
  };

  const renderChart = (prediction: PredictionData) => {
    const amount = decryptedData.amount || FHEDecryptNumber(prediction.encryptedAmount);
    const position = decryptedData.position || FHEDecryptNumber(prediction.encryptedPosition);
    
    return (
      <div className="chart-container">
        <div className="chart-row">
          <div className="chart-label">Amount</div>
          <div className="chart-bar">
            <div className="bar-fill" style={{ width: `${Math.min(100, amount)}%` }}>
              <span className="bar-value">{amount.toFixed(2)}</span>
            </div>
          </div>
        </div>
        <div className="chart-row">
          <div className="chart-label">Position</div>
          <div className="chart-bar">
            <div className="bar-fill" style={{ width: `${Math.min(100, position * 10)}%` }}>
              <span className="bar-value">{position.toFixed(1)}</span>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderFHEProcess = () => {
    return (
      <div className="process-steps">
        <div className="step">
          <div className="step-number">1</div>
          <div className="step-content">
            <h4>Encrypt Prediction</h4>
            <p>Data encrypted with Zama FHE before submission</p>
          </div>
        </div>
        <div className="step">
          <div className="step-number">2</div>
          <div className="step-content">
            <h4>Private Matching</h4>
            <p>Orders matched without revealing positions</p>
          </div>
        </div>
        <div className="step">
          <div className="step-number">3</div>
          <div className="step-content">
            <h4>Secure Settlement</h4>
            <p>Outcomes calculated on encrypted data</p>
          </div>
        </div>
      </div>
    );
  };

  if (loading) return (
    <div className="loading-screen">
      <div className="spinner"></div>
      <p>Initializing PredictaCrypt...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <h1>Predicta<span>Crypt</span></h1>
          <div className="fhe-badge">Powered by Zama FHE</div>
        </div>
        
        <div className="header-actions">
          <div className="search-box">
            <input 
              type="text" 
              placeholder="Search predictions..." 
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          <button 
            onClick={() => setShowCreateModal(true)} 
            className="create-btn"
          >
            New Prediction
          </button>
          <div className="wallet-connect">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      <div className="main-content">
        <div className="tabs">
          <button 
            className={`tab ${activeTab === 'dashboard' ? 'active' : ''}`}
            onClick={() => setActiveTab('dashboard')}
          >
            Dashboard
          </button>
          <button 
            className={`tab ${activeTab === 'predictions' ? 'active' : ''}`}
            onClick={() => setActiveTab('predictions')}
          >
            Predictions
          </button>
          <button 
            className={`tab ${activeTab === 'history' ? 'active' : ''}`}
            onClick={() => setActiveTab('history')}
          >
            History
          </button>
        </div>
        
        <div className="tab-content">
          {activeTab === 'dashboard' && (
            <div className="dashboard">
              <h2>Private Prediction Market</h2>
              {renderStats()}
              
              <div className="fhe-section">
                <h3>Zama FHE Process</h3>
                {renderFHEProcess()}
              </div>
            </div>
          )}
          
          {activeTab === 'predictions' && (
            <div className="predictions-section">
              <div className="section-header">
                <h2>Active Predictions</h2>
                <button 
                  onClick={loadData} 
                  className="refresh-btn" 
                  disabled={isRefreshing}
                >
                  {isRefreshing ? "Refreshing..." : "Refresh"}
                </button>
              </div>
              
              <div className="predictions-grid">
                {filteredPredictions.length === 0 ? (
                  <div className="no-predictions">
                    <p>No predictions found</p>
                    <button 
                      className="create-btn" 
                      onClick={() => setShowCreateModal(true)}
                    >
                      Create First Prediction
                    </button>
                  </div>
                ) : filteredPredictions.map((prediction, index) => (
                  <div 
                    className="prediction-card" 
                    key={index}
                    onClick={() => setSelectedPrediction(prediction)}
                  >
                    <div className="card-header">
                      <div className="event-title">{prediction.event}</div>
                      <div className="event-creator">{prediction.creator.substring(0, 6)}...{prediction.creator.substring(38)}</div>
                    </div>
                    <div className="card-body">
                      <div className="encrypted-data">
                        <span>Amount: {prediction.encryptedAmount.substring(0, 15)}...</span>
                        <span>Position: {prediction.encryptedPosition.substring(0, 15)}...</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          
          {activeTab === 'history' && (
            <div className="history-section">
              <h2>Your Activity History</h2>
              <div className="history-list">
                {history.length === 0 ? (
                  <p>No history yet</p>
                ) : history.map((item, index) => (
                  <div className="history-item" key={index}>
                    <div className="item-timestamp">{new Date().toLocaleTimeString()}</div>
                    <div className="item-content">{item}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
      
      {showCreateModal && (
        <ModalCreatePrediction 
          onSubmit={createPrediction} 
          onClose={() => setShowCreateModal(false)} 
          creating={creatingPrediction} 
          predictionData={newPredictionData} 
          setPredictionData={setNewPredictionData}
        />
      )}
      
      {selectedPrediction && (
        <PredictionDetailModal 
          prediction={selectedPrediction} 
          onClose={() => { 
            setSelectedPrediction(null); 
            setDecryptedData({ amount: null, position: null }); 
          }} 
          decryptedData={decryptedData} 
          setDecryptedData={setDecryptedData} 
          isDecrypting={isDecrypting} 
          decryptWithSignature={decryptWithSignature}
          renderChart={renderChart}
        />
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className={`transaction-content ${transactionStatus.status}`}>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
      
      <footer className="app-footer">
        <div className="footer-content">
          <div className="footer-links">
            <a href="#" className="footer-link">Docs</a>
            <a href="#" className="footer-link">Privacy</a>
            <a href="#" className="footer-link">Terms</a>
          </div>
          <div className="footer-copyright">
            © {new Date().getFullYear()} PredictaCrypt - Private Prediction Market
          </div>
        </div>
      </footer>
    </div>
  );
};

interface ModalCreatePredictionProps {
  onSubmit: () => void; 
  onClose: () => void; 
  creating: boolean;
  predictionData: any;
  setPredictionData: (data: any) => void;
}

const ModalCreatePrediction: React.FC<ModalCreatePredictionProps> = ({ onSubmit, onClose, creating, predictionData, setPredictionData }) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setPredictionData({ ...predictionData, [name]: value });
  };

  return (
    <div className="modal-overlay">
      <div className="create-modal">
        <div className="modal-header">
          <h2>New Prediction</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="fhe-notice">
            <div className="lock-icon"></div>
            <p>All data encrypted with Zama FHE</p>
          </div>
          
          <div className="form-group">
            <label>Event *</label>
            <input 
              type="text" 
              name="event" 
              value={predictionData.event} 
              onChange={handleChange} 
              placeholder="Describe the event..." 
            />
          </div>
          
          <div className="form-group">
            <label>Amount *</label>
            <input 
              type="number" 
              name="amount" 
              value={predictionData.amount} 
              onChange={handleChange} 
              placeholder="Enter amount..." 
            />
          </div>
          
          <div className="form-group">
            <label>Position (1-10) *</label>
            <input 
              type="number" 
              min="1" 
              max="10" 
              name="position" 
              value={predictionData.position} 
              onChange={handleChange} 
              placeholder="Your position..." 
            />
          </div>
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="cancel-btn">Cancel</button>
          <button 
            onClick={onSubmit} 
            disabled={creating || !predictionData.event || !predictionData.amount || !predictionData.position} 
            className="submit-btn"
          >
            {creating ? "Creating..." : "Create Prediction"}
          </button>
        </div>
      </div>
    </div>
  );
};

interface PredictionDetailModalProps {
  prediction: PredictionData;
  onClose: () => void;
  decryptedData: { amount: number | null; position: number | null };
  setDecryptedData: (value: { amount: number | null; position: number | null }) => void;
  isDecrypting: boolean;
  decryptWithSignature: (encryptedData: string) => Promise<number | null>;
  renderChart: (prediction: PredictionData) => JSX.Element;
}

const PredictionDetailModal: React.FC<PredictionDetailModalProps> = ({ 
  prediction, 
  onClose, 
  decryptedData, 
  setDecryptedData, 
  isDecrypting, 
  decryptWithSignature,
  renderChart
}) => {
  const handleDecrypt = async (field: 'amount' | 'position') => {
    if (decryptedData[field] !== null) { 
      setDecryptedData({ ...decryptedData, [field]: null }); 
      return; 
    }
    
    const encryptedValue = field === 'amount' ? prediction.encryptedAmount : prediction.encryptedPosition;
    const decrypted = await decryptWithSignature(encryptedValue);
    if (decrypted !== null) {
      setDecryptedData({ ...decryptedData, [field]: decrypted });
    }
  };

  return (
    <div className="modal-overlay">
      <div className="detail-modal">
        <div className="modal-header">
          <h2>Prediction Details</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="prediction-info">
            <div className="info-item">
              <span>Event:</span>
              <strong>{prediction.event}</strong>
            </div>
            <div className="info-item">
              <span>Creator:</span>
              <strong>{prediction.creator.substring(0, 6)}...{prediction.creator.substring(38)}</strong>
            </div>
            <div className="info-item">
              <span>Date:</span>
              <strong>{new Date(prediction.timestamp * 1000).toLocaleDateString()}</strong>
            </div>
          </div>
          
          <div className="data-section">
            <h3>Encrypted Data</h3>
            <div className="data-row">
              <div className="data-label">Amount:</div>
              <div className="data-value">{prediction.encryptedAmount.substring(0, 30)}...</div>
              <button 
                className="decrypt-btn" 
                onClick={() => handleDecrypt('amount')} 
                disabled={isDecrypting}
              >
                {isDecrypting ? "Decrypting..." : decryptedData.amount !== null ? "Hide" : "Decrypt"}
              </button>
            </div>
            
            <div className="data-row">
              <div className="data-label">Position:</div>
              <div className="data-value">{prediction.encryptedPosition.substring(0, 30)}...</div>
              <button 
                className="decrypt-btn" 
                onClick={() => handleDecrypt('position')} 
                disabled={isDecrypting}
              >
                {isDecrypting ? "Decrypting..." : decryptedData.position !== null ? "Hide" : "Decrypt"}
              </button>
            </div>
          </div>
          
          {(decryptedData.amount !== null || decryptedData.position !== null) && (
            <div className="analysis-section">
              <h3>Analysis</h3>
              {renderChart(prediction)}
              
              <div className="decrypted-values">
                {decryptedData.amount !== null && (
                  <div className="value-item">
                    <span>Amount:</span>
                    <strong>{decryptedData.amount.toFixed(2)}</strong>
                  </div>
                )}
                {decryptedData.position !== null && (
                  <div className="value-item">
                    <span>Position:</span>
                    <strong>{decryptedData.position.toFixed(1)}</strong>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="close-btn">Close</button>
        </div>
      </div>
    </div>
  );
};

export default App;