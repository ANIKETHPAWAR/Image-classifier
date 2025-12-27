// Get references to UI elements
const classifyBtn = document.getElementById('classifyBtn');
const statusDiv = document.getElementById('status');

// Handle button click
classifyBtn.addEventListener('click', async () => {
  // Disable button to prevent multiple clicks
  classifyBtn.disabled = true;
  statusDiv.textContent = 'Processing...';
  
  try {
    // Get the current active tab
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    
    if (!tab) {
      throw new Error('No active tab found');
    }
    
    // Send message to content script to start classification (no token needed)
    chrome.tabs.sendMessage(tab.id, {
      action: 'classifyImages'
    }, (response) => {
      if (chrome.runtime.lastError) {
        throw new Error(chrome.runtime.lastError.message);
      }
      
      if (response && response.success) {
        statusDiv.textContent = `✓ Classified ${response.count} images!`;
        statusDiv.style.color = '#4CAF50';
      } else {
        throw new Error(response?.error || 'Unknown error');
      }
      
      // Re-enable button after a delay
      setTimeout(() => {
        classifyBtn.disabled = false;
      }, 2000);
    });
    
  } catch (error) {
    statusDiv.textContent = `Error: ${error.message}`;
    statusDiv.style.color = '#f44336';
    classifyBtn.disabled = false;
  }
});

