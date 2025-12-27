// Content script that runs on the webpage
// This script scrapes images, calls the API, and displays labels

// Track which images have been processed to avoid duplicates
const processedImages = new WeakSet();

// Store classification results
const classificationResults = [];

// Listen for messages from popup
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'classifyImages') {
    classifyAllImages()
      .then(result => {
        sendResponse({ success: true, count: result.count });
      })
      .catch(error => {
        console.error('Classification error:', error);
        sendResponse({ success: false, error: error.message });
      });
    return true; // Indicates we will send a response asynchronously
  }
});

// Watch for dynamically added images
const observer = new MutationObserver((mutations) => {
  mutations.forEach((mutation) => {
    mutation.addedNodes.forEach((node) => {
      if (node.nodeType === 1) { // Element node
        // Check if the added node is an image
        if (node.tagName === 'IMG' && !processedImages.has(node)) {
          // Small delay to let image load
          setTimeout(() => {
            processSingleImage(node).catch(err => {
              console.error('Error processing dynamically added image:', err);
            });
          }, 500);
        }
        // Check for images inside the added node
        const images = node.querySelectorAll && node.querySelectorAll('img');
        if (images) {
          images.forEach(img => {
            if (!processedImages.has(img)) {
              setTimeout(() => {
                processSingleImage(img).catch(err => {
                  console.error('Error processing dynamically added image:', err);
                });
              }, 500);
            }
          });
        }
      }
    });
  });
});

// Start observing after a short delay to let page load
setTimeout(() => {
  observer.observe(document.body, {
    childList: true,
    subtree: true
  });
}, 1000);

/**
 * Main function to classify all images on the page
 * Enhanced to handle lazy-loaded and dynamically loaded images
 */
async function classifyAllImages() {
  console.log('Starting image classification...');
  
  // Wait a bit for dynamically loaded content
  await new Promise(resolve => setTimeout(resolve, 500));
  
  // Find all image elements with multiple strategies
  const images = new Set();
  
  // Strategy 1: Standard img tags
  document.querySelectorAll('img').forEach(img => images.add(img));
  
  // Strategy 2: Picture elements
  document.querySelectorAll('picture img').forEach(img => images.add(img));
  
  // Strategy 3: Images with lazy loading attributes
  document.querySelectorAll('img[data-src], img[data-lazy-src], img[data-original]').forEach(img => {
    images.add(img);
    // Trigger lazy loading by setting src
    const lazySrc = img.getAttribute('data-src') || img.getAttribute('data-lazy-src') || img.getAttribute('data-original');
    if (lazySrc && !img.src) {
      img.src = lazySrc;
    }
  });
  
  // Strategy 4: Images in common containers (for gallery-like pages)
  const imageContainers = document.querySelectorAll('[class*="image"], [class*="photo"], [class*="gallery"], [class*="thumbnail"]');
  imageContainers.forEach(container => {
    const imgs = container.querySelectorAll('img');
    imgs.forEach(img => images.add(img));
  });
  
  // Convert Set to Array
  const imageArray = Array.from(images);
  
  if (imageArray.length === 0) {
    console.log('No images found on this page');
    return { count: 0 };
  }
  
  console.log(`Found ${imageArray.length} images. Starting classification...`);
  
  // Create progress indicator
  const progressPanel = createProgressPanel(imageArray.length);
  
  let classifiedCount = 0;
  let processedCount = 0;
  
  // Process each image
  for (const img of imageArray) {
    try {
      processedCount++;
      console.log(`Processing image ${processedCount}/${imageArray.length}...`);
      
      // Get the image source URL (try multiple attributes)
      let imageUrl = img.src || 
                     img.getAttribute('data-src') || 
                     img.getAttribute('data-lazy-src') || 
                     img.getAttribute('data-original') ||
                     img.getAttribute('data-url') ||
                     img.currentSrc; // For picture elements
      
      // Skip if no valid URL
      if (!imageUrl || imageUrl === 'null' || imageUrl === 'undefined' || imageUrl.trim() === '') {
        console.log(`Skipping image ${processedCount}: No valid URL`);
        continue;
      }
      
      // Skip data URIs (very small inline images)
      if (imageUrl.startsWith('data:') && imageUrl.length < 1000) {
        console.log(`Skipping image ${processedCount}: Data URI too small`);
        continue;
      }
      
      // If image has lazy loading, trigger it
      if (img.getAttribute('loading') === 'lazy' && !img.complete) {
        img.loading = 'eager';
      }
      
      // Wait for image to load if it's not loaded yet
      if (!img.complete || img.naturalWidth === 0) {
        try {
          await new Promise((resolve, reject) => {
            // If image is already loaded, resolve immediately
            if (img.complete && img.naturalWidth > 0) {
              resolve();
              return;
            }
            
            // Set up load handlers
            img.onload = () => resolve();
            img.onerror = () => reject(new Error('Image load failed'));
            
            // If src is not set but data-src is, set it
            if (!img.src && imageUrl && !imageUrl.startsWith('data:')) {
              img.src = imageUrl;
            }
            
            // Timeout after 5 seconds
            setTimeout(() => {
              if (!img.complete || img.naturalWidth === 0) {
                reject(new Error('Image load timeout'));
              } else {
                resolve();
              }
            }, 5000);
          });
        } catch (error) {
          console.log(`Image ${processedCount} failed to load: ${imageUrl.substring(0, 50)}...`);
          continue; // Skip this image
        }
      }
      
      // Skip very small images (icons/logos) - less than 50x50 pixels
      if (img.naturalWidth < 50 || img.naturalHeight < 50) {
        console.log(`Skipping small image ${processedCount}: ${img.naturalWidth}x${img.naturalHeight}`);
        continue;
      }
      
      // Skip images that are too large (likely full-page backgrounds)
      if (img.naturalWidth > 5000 || img.naturalHeight > 5000) {
        console.log(`Skipping very large image ${processedCount}: ${img.naturalWidth}x${img.naturalHeight}`);
        continue;
      }
      
      // Skip if already processed
      if (processedImages.has(img)) {
        continue;
      }
      
      processedImages.add(img);
      
      console.log(`Classifying image ${processedCount}/${imageArray.length}: ${imageUrl.substring(0, 60)}...`);
      
      // Add delay to avoid rate limiting (process 1 image every 1.5 seconds)
      if (processedCount > 1) {
        await new Promise(resolve => setTimeout(resolve, 1500));
      }
      
      // Classify the image using free public API (via background script)
      const label = await classifyImage(imageUrl, img);
      
      // Update progress
      updateProgressPanel(progressPanel, processedCount, imageArray.length, classifiedCount);
      
      if (label) {
        // Display the label as an overlay
        displayLabel(img, label);
        console.log(`✓ Image ${processedCount} classified: ${label}`);
        
        // Store result
        classificationResults.push({
          url: imageUrl,
          label: label,
          element: img
        });
        
        classifiedCount++;
      } else {
        console.log(`✗ Image ${processedCount} classification failed - check console for details`);
      }
      
    } catch (error) {
      console.error(`Error processing image ${processedCount}:`, error);
      // Continue with next image even if one fails
    }
  }
  
  console.log(`Classification complete: ${classifiedCount} images classified out of ${imageArray.length} found`);
  
  // Remove progress panel
  if (progressPanel) {
    progressPanel.remove();
  }
  
  // Create results panel
  createResultsPanel(classifiedCount, imageArray.length);
  
  return { count: classifiedCount };
}

/**
 * Create progress panel
 */
function createProgressPanel(total) {
  const panel = document.createElement('div');
  panel.id = 'image-classifier-progress';
  panel.style.cssText = `
    position: fixed;
    top: 20px;
    right: 20px;
    width: 300px;
    background: white;
    border: 2px solid #4CAF50;
    border-radius: 8px;
    box-shadow: 0 4px 12px rgba(0,0,0,0.3);
    z-index: 999998;
    font-family: Arial, sans-serif;
    padding: 16px;
  `;
  
  panel.innerHTML = `
    <div style="font-weight: bold; margin-bottom: 8px;">🖼️ Classifying Images...</div>
    <div style="font-size: 14px; color: #666; margin-bottom: 12px;">
      <span id="progress-text">0 / ${total}</span>
    </div>
    <div style="background: #f0f0f0; border-radius: 4px; height: 20px; overflow: hidden;">
      <div id="progress-bar" style="background: #4CAF50; height: 100%; width: 0%; transition: width 0.3s;"></div>
    </div>
    <div style="font-size: 12px; color: #666; margin-top: 8px;">
      Classified: <span id="classified-count">0</span>
    </div>
  `;
  
  document.body.appendChild(panel);
  return panel;
}

/**
 * Update progress panel
 */
function updateProgressPanel(panel, current, total, classified) {
  if (!panel) return;
  
  const progressText = panel.querySelector('#progress-text');
  const progressBar = panel.querySelector('#progress-bar');
  const classifiedCount = panel.querySelector('#classified-count');
  
  if (progressText) {
    progressText.textContent = `${current} / ${total}`;
  }
  if (progressBar) {
    const percentage = Math.min((current / total) * 100, 100);
    progressBar.style.width = `${percentage}%`;
  }
  if (classifiedCount) {
    classifiedCount.textContent = classified;
  }
}

/**
 * Process a single image (used for dynamically added images)
 */
async function processSingleImage(img) {
  if (processedImages.has(img)) {
    return;
  }
  
  try {
    // Get the image source URL
    let imageUrl = img.src || 
                   img.getAttribute('data-src') || 
                   img.getAttribute('data-lazy-src') || 
                   img.getAttribute('data-original') ||
                   img.getAttribute('data-url') ||
                   img.currentSrc;
    
    if (!imageUrl || imageUrl === 'null' || imageUrl === 'undefined' || imageUrl.trim() === '') {
      return;
    }
    
    if (imageUrl.startsWith('data:') && imageUrl.length < 1000) {
      return;
    }
    
    // Wait for image to load
    if (!img.complete || img.naturalWidth === 0) {
      await new Promise((resolve, reject) => {
        if (img.complete && img.naturalWidth > 0) {
          resolve();
          return;
        }
        img.onload = resolve;
        img.onerror = reject;
        setTimeout(() => reject(new Error('Timeout')), 5000);
      });
    }
    
    // Skip small or very large images
    if (img.naturalWidth < 50 || img.naturalHeight < 50) {
      return;
    }
    if (img.naturalWidth > 5000 || img.naturalHeight > 5000) {
      return;
    }
    
    processedImages.add(img);
    
    const label = await classifyImage(imageUrl, img);
    if (label) {
      displayLabel(img, label);
      console.log(`✓ Dynamically added image classified: ${label}`);
    }
  } catch (error) {
    // Silently fail for dynamically added images
    console.log('Could not process dynamically added image');
  }
}

/**
 * Main classification function - routes through background script to avoid CORS
 */
async function classifyImage(imageUrl, imgElement = null) {
  try {
    let base64Image = null;
    
    // Strategy 1: Try to get base64 from canvas (only works for same-origin images)
    if (imgElement && imgElement.complete && imgElement.naturalWidth > 0) {
      try {
        if (!imgElement.crossOrigin) {
          imgElement.crossOrigin = 'anonymous';
        }
        base64Image = await imageToBase64(imgElement);
      } catch (canvasError) {
        // Canvas tainted (CORS) - will fetch via background script
        base64Image = null;
      }
    }
    
    // Strategy 2: Fetch image through background script if we don't have base64
    if (!base64Image && imageUrl && !imageUrl.startsWith('data:')) {
      try {
        const response = await new Promise((resolve, reject) => {
          chrome.runtime.sendMessage(
            { action: 'fetchImage', imageUrl: imageUrl },
            (response) => {
              if (chrome.runtime.lastError) {
                reject(new Error(chrome.runtime.lastError.message));
              } else if (response && response.success) {
                resolve(response.base64);
              } else {
                reject(new Error(response?.error || 'Failed to fetch image'));
              }
            }
          );
        });
        base64Image = response;
      } catch (fetchError) {
        // If fetch fails, we'll try URL-based classification
        base64Image = null;
      }
    }
    
    // Strategy 3: Classify via background script (handles both URL and base64)
    const result = await new Promise((resolve, reject) => {
      chrome.runtime.sendMessage(
        { 
          action: 'classifyImage', 
          imageUrl: imageUrl,
          base64Image: base64Image 
        },
        (response) => {
          if (chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
          } else if (response && response.success) {
            resolve(response.result);
          } else {
            reject(new Error(response?.error || 'Classification failed'));
          }
        }
      );
    });
    
    return result;
    
  } catch (error) {
    console.error(`Error classifying image:`, {
      error: error.message,
      url: imageUrl ? imageUrl.substring(0, 60) + '...' : 'unknown'
    });
    return null;
  }
}

/**
 * Convert image element to base64 using canvas
 * Note: Will fail with SecurityError if image is from different origin (CORS)
 */
function imageToBase64(imgElement) {
  return new Promise((resolve, reject) => {
    try {
      // Check if image is from same origin
      try {
        const canvas = document.createElement('canvas');
        canvas.width = imgElement.naturalWidth;
        canvas.height = imgElement.naturalHeight;
        
        const ctx = canvas.getContext('2d');
        ctx.drawImage(imgElement, 0, 0);
        
        // This will throw SecurityError if canvas is tainted (CORS)
        const base64 = canvas.toDataURL('image/jpeg', 0.9).split(',')[1];
        resolve(base64);
      } catch (canvasError) {
        // Canvas is tainted - reject with the error
        reject(canvasError);
      }
    } catch (error) {
      reject(error);
    }
  });
}

// Removed classifyImageByUrl - now handled by background script

/**
 * Convert image blob to base64 string
 */
function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      // Remove data URL prefix (data:image/...;base64,)
      const base64 = reader.result.split(',')[1];
      resolve(base64);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

/**
 * Display a label overlay on top of an image
 */
function displayLabel(imgElement, label) {
  // Check if overlay already exists for this image
  if (imgElement.dataset.labelOverlay === 'true') {
    return; // Already has an overlay
  }
  
  // Mark this image as having an overlay
  imgElement.dataset.labelOverlay = 'true';
  
  // Create a wrapper div if the image doesn't have one
  let wrapper = imgElement.parentElement;
  const needsWrapper = !wrapper || wrapper === document.body;
  
  if (needsWrapper) {
    wrapper = document.createElement('div');
    wrapper.style.position = 'relative';
    wrapper.style.display = 'inline-block';
    imgElement.parentNode.insertBefore(wrapper, imgElement);
    wrapper.appendChild(imgElement);
  } else {
    // Ensure parent has relative positioning
    const computedStyle = window.getComputedStyle(wrapper);
    if (computedStyle.position === 'static') {
      wrapper.style.position = 'relative';
    }
  }
  
  // Create the label overlay element
  const overlay = document.createElement('div');
  overlay.textContent = label;
  overlay.style.cssText = `
    position: absolute;
    bottom: 0;
    left: 0;
    right: 0;
    background-color: rgba(0, 0, 0, 0.7);
    color: white;
    padding: 4px 8px;
    font-size: 12px;
    font-weight: bold;
    text-align: center;
    z-index: 10000;
    pointer-events: none;
    word-wrap: break-word;
    border-radius: 0 0 4px 4px;
  `;
  
  // Append overlay to wrapper
  wrapper.appendChild(overlay);
}

/**
 * Create a results panel to display all classifications
 */
function createResultsPanel(classifiedCount, totalCount) {
  // Remove existing panel if any
  const existingPanel = document.getElementById('image-classifier-results');
  if (existingPanel) {
    existingPanel.remove();
  }
  
  // Create results panel
  const panel = document.createElement('div');
  panel.id = 'image-classifier-results';
  panel.style.cssText = `
    position: fixed;
    top: 20px;
    right: 20px;
    width: 350px;
    max-height: 600px;
    background: white;
    border: 2px solid #4CAF50;
    border-radius: 8px;
    box-shadow: 0 4px 12px rgba(0,0,0,0.3);
    z-index: 999999;
    font-family: Arial, sans-serif;
    overflow: hidden;
    display: flex;
    flex-direction: column;
  `;
  
  // Header
  const header = document.createElement('div');
  header.style.cssText = `
    background: #4CAF50;
    color: white;
    padding: 12px 16px;
    font-weight: bold;
    font-size: 16px;
    display: flex;
    justify-content: space-between;
    align-items: center;
  `;
  header.innerHTML = `
    <span>🖼️ Classification Results</span>
    <button id="close-results-panel" style="background: rgba(255,255,255,0.2); border: none; color: white; padding: 4px 12px; border-radius: 4px; cursor: pointer; font-size: 12px;">✕ Close</button>
  `;
  
  // Stats
  const stats = document.createElement('div');
  stats.style.cssText = `
    padding: 12px 16px;
    background: #f5f5f5;
    border-bottom: 1px solid #ddd;
    font-size: 14px;
  `;
  stats.innerHTML = `
    <strong>${classifiedCount}</strong> of <strong>${totalCount}</strong> images classified
  `;
  
  // Results list
  const resultsList = document.createElement('div');
  resultsList.style.cssText = `
    padding: 8px;
    overflow-y: auto;
    max-height: 400px;
    font-size: 12px;
  `;
  
  if (classificationResults.length === 0) {
    resultsList.innerHTML = `
      <div style="padding: 20px; text-align: center; color: #666;">
        <p>No images were successfully classified.</p>
        <p style="font-size: 11px; margin-top: 8px;">Check the browser console (F12) for error details.</p>
      </div>
    `;
  } else {
    classificationResults.forEach((result, index) => {
      const item = document.createElement('div');
      item.style.cssText = `
        padding: 8px;
        margin: 4px 0;
        background: #f9f9f9;
        border-left: 3px solid #4CAF50;
        border-radius: 4px;
        cursor: pointer;
      `;
      item.innerHTML = `
        <div style="font-weight: bold; color: #333; margin-bottom: 4px;">${result.label}</div>
        <div style="color: #666; font-size: 10px; word-break: break-all;">${result.url.substring(0, 60)}...</div>
      `;
      item.onclick = () => {
        result.element.scrollIntoView({ behavior: 'smooth', block: 'center' });
        result.element.style.outline = '3px solid #4CAF50';
        setTimeout(() => {
          result.element.style.outline = '';
        }, 2000);
      };
      resultsList.appendChild(item);
    });
  }
  
  // Close button handler
  header.querySelector('#close-results-panel').onclick = () => {
    panel.remove();
  };
  
  // Assemble panel
  panel.appendChild(header);
  panel.appendChild(stats);
  panel.appendChild(resultsList);
  
  // Add to page
  document.body.appendChild(panel);
  
  // Auto-close after 30 seconds (optional)
  setTimeout(() => {
    if (document.getElementById('image-classifier-results')) {
      const closeBtn = document.getElementById('close-results-panel');
      if (closeBtn) closeBtn.click();
    }
  }, 30000);
}

