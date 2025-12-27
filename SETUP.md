# Quick Setup Guide

## Step 1: Prepare Icons (Optional)

The extension references icon files. You have two options:

**Option A: Create simple icons**

- Create three PNG files: `icon16.png`, `icon48.png`, `icon128.png`
- Any simple image will work (even a 1x1 pixel image)

**Option B: Remove icon references**

- Edit `manifest.json` and remove the `"default_icon"` and `"icons"` sections
- The extension will work without icons, just won't have a custom icon in Chrome

## Step 2: Load Extension in Chrome

1. Open Chrome
2. Go to `chrome://extensions/`
3. Enable **Developer mode** (toggle in top-right corner)
4. Click **Load unpacked**
5. Select the `img-ext` folder
6. The extension should now appear in your extensions list

## Step 3: Test the Extension

1. Navigate to any webpage with images (e.g., `https://unsplash.com`)
2. Click the extension icon in Chrome toolbar
3. (Optional) Enter your Hugging Face API token
4. Click **"Classify Images"**
5. Wait for processing - labels will appear as overlays on images

## Troubleshooting

- **Extension icon not showing**: Make sure you created the icon files or removed icon references from manifest.json
- **"No active tab found" error**: Make sure you're on a regular webpage (not chrome:// pages)
- **API errors**: Try adding a Hugging Face API token for better rate limits
- **No labels appearing**: Open browser console (F12) to see error messages

## Getting Hugging Face API Token

1. Visit https://huggingface.co
2. Sign up or log in
3. Go to Settings → Access Tokens
4. Create a new token (read access is enough)
5. Copy and paste into the extension popup

**Note**: Extension works without a token but may hit rate limits faster.
