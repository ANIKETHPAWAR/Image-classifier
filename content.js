// Simple Image Classifier Extension
// Scrapes images, classifies them, and displays labels

const classificationResults = [];

// Listen for classification request
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'classifyImages') {
    classifyAllImages()
      .then(result => {
        sendResponse({ success: true, count: result.count });
      })
      .catch(error => {
        sendResponse({ success: false, error: error.message });
      });
    return true;
  }
});

/**
 * Main function: Find and classify all images
 */
async function classifyAllImages() {
  // Find all images
  const images = document.querySelectorAll('img');
  
  if (images.length === 0) {
    console.log('No images found');
    return { count: 0 };
  }
  
  console.log(`Found ${images.length} images. Classifying...`);
  
  // Show progress
  const progressPanel = showProgress(images.length);
  
  let classifiedCount = 0;
  
  // Process images one by one
  for (let i = 0; i < images.length; i++) {
    const img = images[i];
    
    try {
      // Get image URL
      const imageUrl = img.src || img.getAttribute('data-src') || img.getAttribute('data-lazy-src');
      
      if (!imageUrl || imageUrl.startsWith('data:') || imageUrl.length < 10) {
        continue;
      }
      
      // Skip small images
      if (img.naturalWidth < 50 || img.naturalHeight < 50) {
        continue;
      }
      
      // Wait for image to load
      if (!img.complete) {
        await new Promise((resolve) => {
          img.onload = resolve;
          img.onerror = resolve;
          setTimeout(resolve, 2000);
        });
      }
      
      // Update progress
      updateProgress(progressPanel, i + 1, images.length, classifiedCount);
      
      // Classify image
      const label = await classifyImage(imageUrl);
      
      if (label) {
        // Display label on image
        displayLabel(img, label);
        
        // Store result
        classificationResults.push({
          url: imageUrl,
          label: label,
          element: img
        });
        
        classifiedCount++;
        console.log(`✓ Classified: ${label} on image ${i + 1}`);
        
        // Small delay to ensure DOM updates
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      
      // Small delay to avoid rate limiting
      await new Promise(resolve => setTimeout(resolve, 2000));
      
    } catch (error) {
      console.log(`Error processing image ${i + 1}: ${error.message}`);
    }
  }
  
  // Hide progress, show results
  progressPanel.remove();
  showResults(classifiedCount, images.length);
  
  console.log(`Done! Classified ${classifiedCount} of ${images.length} images`);
  return { count: classifiedCount };
}

/**
 * Classify image using Hugging Face API via background script
 */
async function classifyImage(imageUrl) {
  try {
    const response = await new Promise((resolve, reject) => {
      chrome.runtime.sendMessage(
        { action: 'classifyImage', imageUrl: imageUrl },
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
    
    return response;
  } catch (error) {
    console.error(`Classification error: ${error.message}`);
    return null;
  }
}

/**
 * Display label overlay on image - Enhanced to show tags prominently
 */
function displayLabel(img, label) {
  if (img.dataset.labeled === 'true') return;
  img.dataset.labeled = 'true';
  
  // Get or create wrapper for proper positioning
  let wrapper = img.parentElement;
  let needsWrapper = false;
  
  // Check if we need a wrapper
  if (!wrapper || wrapper === document.body) {
    needsWrapper = true;
  } else {
    const computedStyle = window.getComputedStyle(wrapper);
    if (computedStyle.position === 'static') {
      needsWrapper = true;
    }
  }
  
  // Create wrapper if needed
  if (needsWrapper) {
    wrapper = document.createElement('div');
    wrapper.style.position = 'relative';
    wrapper.style.display = 'inline-block';
    wrapper.style.width = img.width ? `${img.width}px` : 'auto';
    wrapper.style.height = img.height ? `${img.height}px` : 'auto';
    
    // Insert wrapper before image
    if (img.parentNode) {
      img.parentNode.insertBefore(wrapper, img);
    }
    wrapper.appendChild(img);
  } else {
    // Ensure parent has relative positioning
    wrapper.style.position = 'relative';
  }
  
  // Remove any existing overlays
  const existingLabel = wrapper.querySelector('.image-classifier-label');
  const existingBadge = wrapper.querySelector('.image-classifier-badge');
  if (existingLabel) existingLabel.remove();
  if (existingBadge) existingBadge.remove();
  
  // Create label overlay - positioned at bottom of image
  const overlay = document.createElement('div');
  overlay.className = 'image-classifier-label';
  overlay.textContent = label;
  overlay.style.cssText = `
    position: absolute;
    bottom: 0;
    left: 0;
    right: 0;
    width: 100%;
    min-height: 40px;
    background: linear-gradient(to top, rgba(0,0,0,0.95), rgba(0,0,0,0.75));
    color: white;
    padding: 10px 12px;
    font-size: 13px;
    font-weight: bold;
    text-align: center;
    z-index: 999999;
    pointer-events: none;
    border-radius: 0 0 8px 8px;
    box-shadow: 0 -2px 10px rgba(0,0,0,0.4);
    word-wrap: break-word;
    word-break: break-word;
    white-space: normal;
    writing-mode: horizontal-tb;
    direction: ltr;
    line-height: 1.4;
    text-shadow: 1px 1px 3px rgba(0,0,0,0.9);
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-wrap: wrap;
  `;
  
  wrapper.appendChild(overlay);
  
  // Add badge indicator on top-right
  const badge = document.createElement('div');
  badge.className = 'image-classifier-badge';
  badge.innerHTML = '🏷️';
  badge.style.cssText = `
    position: absolute;
    top: 10px;
    right: 10px;
    background: rgba(76, 175, 80, 0.95);
    color: white;
    width: 32px;
    height: 32px;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 16px;
    z-index: 999999;
    pointer-events: none;
    box-shadow: 0 2px 8px rgba(0,0,0,0.4);
    border: 2px solid white;
  `;
  wrapper.appendChild(badge);
  
  // Force a reflow to ensure visibility
  void wrapper.offsetHeight;
}

/**
 * Show progress panel
 */
function showProgress(total) {
  const panel = document.createElement('div');
  panel.id = 'classifier-progress';
  panel.style.cssText = `
    position: fixed;
    top: 20px;
    right: 20px;
    width: 280px;
    background: white;
    border: 2px solid #4CAF50;
    border-radius: 8px;
    box-shadow: 0 4px 12px rgba(0,0,0,0.3);
    z-index: 999999;
    padding: 16px;
    font-family: Arial, sans-serif;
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
 * Update progress
 */
function updateProgress(panel, current, total, classified) {
  const text = panel.querySelector('#progress-text');
  const bar = panel.querySelector('#progress-bar');
  const count = panel.querySelector('#classified-count');
  
  if (text) text.textContent = `${current} / ${total}`;
  if (bar) bar.style.width = `${(current / total) * 100}%`;
  if (count) count.textContent = classified;
}

/**
 * Show results panel
 */
function showResults(classified, total) {
  // Remove existing panel
  const existing = document.getElementById('classifier-results');
  if (existing) existing.remove();
  
  const panel = document.createElement('div');
  panel.id = 'classifier-results';
  panel.style.cssText = `
    position: fixed;
    top: 20px;
    right: 20px;
    width: 320px;
    max-height: 500px;
    background: white;
    border: 2px solid #4CAF50;
    border-radius: 8px;
    box-shadow: 0 4px 12px rgba(0,0,0,0.3);
    z-index: 999999;
    font-family: Arial, sans-serif;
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
    display: flex;
    justify-content: space-between;
    align-items: center;
  `;
  header.innerHTML = `
    <span>📊 Results</span>
    <button id="close-results" style="background: rgba(255,255,255,0.2); border: none; color: white; padding: 4px 12px; border-radius: 4px; cursor: pointer;">✕</button>
  `;
  
  // Stats
  const stats = document.createElement('div');
  stats.style.cssText = `padding: 12px 16px; background: #f5f5f5; border-bottom: 1px solid #ddd;`;
  stats.innerHTML = `<strong>${classified}</strong> of <strong>${total}</strong> images classified`;
  
  // Results list
  const list = document.createElement('div');
  list.style.cssText = `padding: 8px; overflow-y: auto; max-height: 350px;`;
  
  if (classificationResults.length === 0) {
    list.innerHTML = `<div style="padding: 20px; text-align: center; color: #666;">No images classified. Check console for errors.</div>`;
  } else {
    classificationResults.forEach((result, i) => {
      const item = document.createElement('div');
      item.style.cssText = `
        padding: 10px;
        margin: 4px 0;
        background: #f9f9f9;
        border-left: 3px solid #4CAF50;
        border-radius: 4px;
        cursor: pointer;
      `;
      item.innerHTML = `
        <div style="font-weight: bold; color: #333;">${result.label}</div>
        <div style="font-size: 10px; color: #666; margin-top: 4px;">Image ${i + 1}</div>
      `;
      item.onclick = () => {
        result.element.scrollIntoView({ behavior: 'smooth', block: 'center' });
        result.element.style.outline = '3px solid #4CAF50';
        setTimeout(() => result.element.style.outline = '', 2000);
      };
      list.appendChild(item);
    });
  }
  
  // Close button
  header.querySelector('#close-results').onclick = () => panel.remove();
  
  panel.appendChild(header);
  panel.appendChild(stats);
  panel.appendChild(list);
  document.body.appendChild(panel);
}
