// Background Service Worker - Handles API calls (bypasses CORS)

// Imagga API credentials
const IMAGGA_AUTH = 'Basic YWNjX2YwNTgxNGI3ZmY5OWYxNTo4NWM0ZTRhN2ZlMWM1OGJhNTZhYTI0MjFjYjJhN2ZlOQ==';
const IMAGGA_API_URL = 'https://api.imagga.com/v2/tags';

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'classifyImage') {
    classifyImage(request.imageUrl)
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
 * Classify image using Imagga API
 */
async function classifyImage(imageUrl) {
  try {
    // Imagga API accepts image URLs directly - no need to convert to base64
    const apiUrl = `${IMAGGA_API_URL}?image_url=${encodeURIComponent(imageUrl)}`;
    
    const response = await fetch(apiUrl, {
      method: 'GET',
      headers: {
        'Authorization': IMAGGA_AUTH
      }
    });
    
    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Imagga API error ${response.status}: ${errorText.substring(0, 100)}`);
    }
    
    const data = await response.json();
    return parseImaggaResponse(data);
    
  } catch (error) {
    throw new Error(`Classification failed: ${error.message}`);
  }
}

/**
 * Parse Imagga API response - Returns top tags
 */
function parseImaggaResponse(data) {
  if (data.result && data.result.tags && data.result.tags.length > 0) {
    // Get top 3 tags with good confidence (>30%)
    const topTags = data.result.tags
      .filter(tag => (tag.confidence || 0) > 30)
      .slice(0, 3);
    
    if (topTags.length === 0) {
      // If no tags with >30% confidence, use top tag anyway
      const primaryTag = data.result.tags[0];
      const label = primaryTag.tag.en || primaryTag.tag || 'Unknown';
      const confidence = (primaryTag.confidence || 0).toFixed(1);
      return `${label} (${confidence}%)`;
    }
    
    // Format: Show top tag prominently, or combine top 2-3 tags
    if (topTags.length === 1) {
      const tag = topTags[0];
      const label = tag.tag.en || tag.tag || 'Unknown';
      const confidence = (tag.confidence || 0).toFixed(1);
      return `${label} (${confidence}%)`;
    } else {
      // Show top 2-3 tags
      const tagsText = topTags.map((tag, index) => {
        const label = tag.tag.en || tag.tag || 'Unknown';
        const confidence = (tag.confidence || 0).toFixed(0);
        return index === 0 ? `${label} (${confidence}%)` : `${label}`;
      }).join(' • ');
      
      return tagsText;
    }
  }
  
  throw new Error('No tags found in response');
}
