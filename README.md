# Image Classifier Chrome Extension

A simple Chrome Extension (Manifest V3) that classifies images on any webpage using Hugging Face's Vision Transformer (ViT) model.

## Features

- 🖼️ Scrapes all `<img>` elements from the current webpage
- 🤖 Classifies images using Hugging Face's ViT model
- 🏷️ Displays classification labels as overlays on images
- ⚡ Skips small images (icons/logos under 50x50 pixels)
- 🔒 Optional API token support for higher rate limits
- 📝 Logs image URLs and labels to console for debugging

## Installation

1. **Download or clone this repository**

2. **Create icon files** (optional but recommended):
   - Create `icon16.png`, `icon48.png`, and `icon128.png` in the extension directory
   - Or remove the icon references from `manifest.json` if you don't need them

3. **Load the extension in Chrome**:
   - Open Chrome and navigate to `chrome://extensions/`
   - Enable "Developer mode" (toggle in top right)
   - Click "Load unpacked"
   - Select the extension directory

## Usage

1. Navigate to any webpage with images
2. Click the extension icon in the Chrome toolbar
3. (Optional) Enter your Hugging Face API token for higher rate limits
4. Click "Classify Images"
5. Wait for processing - labels will appear as overlays on each image

## Getting a Hugging Face API Token (Optional)

1. Go to [huggingface.co](https://huggingface.co)
2. Sign up or log in
3. Go to Settings → Access Tokens
4. Create a new token
5. Paste it in the extension popup

**Note**: The extension works without a token, but you may hit rate limits. Using a token provides higher rate limits.

## Files Structure

```
img-ext/
├── manifest.json      # Extension manifest (Manifest V3)
├── popup.html         # Extension popup UI
├── popup.js           # Popup logic and message passing
├── content.js         # Content script (runs on webpages)
└── README.md          # This file
```

## How It Works

1. **Popup (`popup.html` + `popup.js`)**: 
   - Provides UI to trigger classification
   - Sends message to content script with API token

2. **Content Script (`content.js`)**:
   - Finds all `<img>` elements on the page
   - Filters out small images (< 50x50px)
   - Fetches each image and converts to base64
   - Sends to Hugging Face API for classification
   - Displays labels as overlays on images

## API Details

- **Model**: `google/vit-base-patch16-224` (Vision Transformer)
- **Endpoint**: `https://api-inference.huggingface.co/models/google/vit-base-patch16-224`
- **Input**: Base64-encoded image or image URL
- **Output**: Array of predictions with labels and confidence scores

## Error Handling

- Gracefully handles CORS errors
- Skips broken or inaccessible images
- Retries on API rate limits (503 errors)
- Logs errors to console for debugging

## Limitations

- Images must be accessible (CORS may block some)
- API rate limits apply (higher with token)
- First API call may take longer (model loading)
- Very small images are skipped automatically

## Troubleshooting

- **No labels appearing**: Check browser console for errors
- **API errors**: Try adding a Hugging Face API token
- **Images not found**: Ensure images are actual `<img>` tags (not CSS backgrounds)
- **CORS errors**: Some images from external domains may not be accessible

## License

Free to use and modify.

