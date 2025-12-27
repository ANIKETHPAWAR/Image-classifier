// Background service worker - handles all API calls and image fetching (bypasses CORS)
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'fetchImage') {
    // Fetch image and convert to base64
    fetch(request.imageUrl)
      .then(response => {
        if (!response.ok) {
          throw new Error(`HTTP error! status: ${response.status}`);
        }
        return response.blob();
      })
      .then(blob => {
        // Convert blob to base64
        const reader = new FileReader();
        reader.onloadend = () => {
          const base64 = reader.result.split(',')[1];
          sendResponse({ success: true, base64: base64 });
        };
        reader.onerror = () => {
          sendResponse({ success: false, error: 'Failed to read blob' });
        };
        reader.readAsDataURL(blob);
      })
      .catch(error => {
        sendResponse({ success: false, error: error.message });
      });
    
    return true; // Indicates we will send a response asynchronously
  }
  
  if (request.action === 'classifyImage') {
    // Classify image via Hugging Face API (background script has CORS permissions)
    console.log(`[Background] Received classification request for: ${request.imageUrl ? request.imageUrl.substring(0, 50) : 'no URL'}...`);
    console.log(`[Background] Has base64: ${!!request.base64Image}`);
    
    classifyImageViaAPI(request.imageUrl, request.base64Image)
      .then(result => {
        console.log(`[Background] Classification successful: ${result}`);
        sendResponse({ success: true, result: result });
      })
      .catch(error => {
        console.error(`[Background] Classification failed: ${error.message}`);
        console.error(`[Background] Stack: ${error.stack}`);
        sendResponse({ success: false, error: error.message });
      });
    
    return true;
  }
  
  // Test API connectivity
  if (request.action === 'testAPI') {
    testAPIConnectivity()
      .then(result => {
        sendResponse({ success: true, result: result });
      })
      .catch(error => {
        sendResponse({ success: false, error: error.message });
      });
    return true;
  }
});

/**
 * Classify image using Hugging Face API
 */
async function classifyImageViaAPI(imageUrl, base64Image) {
  const apiUrl = 'https://api-inference.huggingface.co/models/google/vit-base-patch16-224';
  const maxRetries = 3;
  let retryCount = 0;
  let lastError = null;
  
  // First, ensure we have base64 image data
  if (!base64Image && imageUrl && !imageUrl.startsWith('data:')) {
    try {
      console.log(`[Background] Fetching image to convert to base64: ${imageUrl.substring(0, 50)}...`);
      const imgResponse = await fetch(imageUrl);
      if (imgResponse.ok) {
        const blob = await imgResponse.blob();
        base64Image = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () => {
            const base64 = reader.result.split(',')[1];
            resolve(base64);
          };
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        });
        console.log(`[Background] Image converted to base64 successfully`);
      } else {
        throw new Error(`Failed to fetch image: ${imgResponse.status}`);
      }
    } catch (fetchError) {
      console.error(`[Background] Failed to fetch image: ${fetchError.message}`);
      lastError = fetchError;
    }
  }
  
  // If we still don't have base64, we can't proceed
  if (!base64Image) {
    throw new Error(`No image data available. ${lastError ? lastError.message : 'Image fetch failed'}`);
  }
  
  // Now try classification with base64
  while (retryCount <= maxRetries) {
    try {
      console.log(`[Background] Attempting classification (attempt ${retryCount + 1}/${maxRetries + 1})...`);
      
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          inputs: base64Image
        })
      });
      
      const responseText = await response.text();
      console.log(`[Background] API response status: ${response.status}`);
      
      if (response.ok) {
        try {
          const data = JSON.parse(responseText);
          const result = parseAPIResponse(data);
          console.log(`[Background] Classification successful: ${result}`);
          return result;
        } catch (parseError) {
          console.error(`[Background] Failed to parse response: ${parseError.message}`);
          console.error(`[Background] Response text: ${responseText.substring(0, 200)}`);
          throw new Error(`Invalid JSON response: ${parseError.message}`);
        }
      } else if (response.status === 503) {
        // Model loading - wait and retry
        const retryAfter = response.headers.get('Retry-After') || '20';
        const waitTime = parseInt(retryAfter) * 1000;
        console.log(`[Background] Model is loading, waiting ${retryAfter}s (${waitTime}ms)...`);
        await new Promise(resolve => setTimeout(resolve, waitTime));
        retryCount++;
        continue;
      } else if (response.status === 429) {
        // Rate limited - wait longer
        console.log(`[Background] Rate limited, waiting 10s...`);
        await new Promise(resolve => setTimeout(resolve, 10000));
        retryCount++;
        continue;
      } else {
        // Other error
        console.error(`[Background] API error ${response.status}: ${responseText.substring(0, 200)}`);
        lastError = new Error(`API error: ${response.status} - ${responseText.substring(0, 100)}`);
        
        // If it's a client error (4xx), don't retry
        if (response.status >= 400 && response.status < 500) {
          throw lastError;
        }
        
        // For server errors, retry
        if (retryCount < maxRetries) {
          retryCount++;
          await new Promise(resolve => setTimeout(resolve, 3000));
          continue;
        }
        throw lastError;
      }
    } catch (error) {
      console.error(`[Background] Classification attempt ${retryCount + 1} failed: ${error.message}`);
      lastError = error;
      
      if (retryCount < maxRetries) {
        retryCount++;
        const waitTime = Math.min(3000 * retryCount, 10000); // Exponential backoff, max 10s
        console.log(`[Background] Retrying in ${waitTime}ms...`);
        await new Promise(resolve => setTimeout(resolve, waitTime));
        continue;
      }
      
      throw new Error(`Classification failed after ${maxRetries + 1} attempts: ${error.message}`);
    }
  }
  
  throw new Error(`Classification failed: ${lastError ? lastError.message : 'Unknown error'}`);
}

/**
 * Parse Hugging Face API response
 */
function parseAPIResponse(data) {
  let predictions;
  if (Array.isArray(data)) {
    predictions = data[0];
  } else if (data.error) {
    throw new Error(data.error);
  } else {
    predictions = data;
  }
  
  if (!predictions || !Array.isArray(predictions) || predictions.length === 0) {
    throw new Error('Invalid API response format');
  }
  
  const topPrediction = predictions[0];
  const label = topPrediction.label || topPrediction.label_name || 'Unknown';
  const score = topPrediction.score || 0;
  
  return `${label} (${(score * 100).toFixed(1)}%)`;
}

/**
 * Test API connectivity
 */
async function testAPIConnectivity() {
  const apiUrl = 'https://api-inference.huggingface.co/models/google/vit-base-patch16-224';
  
  try {
    // Create a small test image (1x1 pixel PNG in base64)
    const testImageBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    
    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        inputs: testImageBase64
      })
    });
    
    const responseText = await response.text();
    console.log(`[Background] Test API response: ${response.status} - ${responseText.substring(0, 100)}`);
    
    return {
      status: response.status,
      ok: response.ok,
      message: response.ok ? 'API is accessible' : `API returned ${response.status}: ${responseText.substring(0, 100)}`
    };
  } catch (error) {
    console.error(`[Background] Test API failed: ${error.message}`);
    return {
      status: 0,
      ok: false,
      message: `API test failed: ${error.message}`
    };
  }
}

