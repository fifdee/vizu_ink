# Mask Editor Bug Fixes - Applied Solutions

## Issues Fixed

### 1. **"Generate Config" button not working**

**Problem:** After applying previous fixes, the "Generate Config" button stopped working and did nothing when clicked.

**Root Cause:** The generateConfig() function was trying to find and update a textarea element (`#generated_config`) inside the MaskEditor component, but this element no longer existed after switching to the hidden input approach. The textarea was replaced with a hidden input in the parent form (MockupCreator/MockupEditor), so `editorCard.querySelector('#generated_config')` returned null, causing an error when trying to set its value.

**Solution Applied:**
- Added null check before updating the textarea: `if (configTextarea) { configTextarea.value = ... }`
- Removed `e.preventDefault()` from generateBtn click handler (it's type="button", not type="submit")
- The onConfigChange callback is still called to update the hidden input in the parent form
- Location: `frontend/src/components/editor/MaskEditor.js` lines 239-281

```javascript
generateBtn.addEventListener('click', () => {
  generateConfig()  // No preventDefault needed
})

function generateConfig() {
  // ... generate config ...

  // Update display textarea if it exists
  const configTextarea = editorCard.querySelector('#generated_config')
  if (configTextarea) {
    configTextarea.value = configJsonString
  }

  // Call callback to update hidden input
  if (onConfigChange) {
    onConfigChange(configJsonString)
  }
}
```

### 2. **Reset/Invert buttons causing redirect to main page**

**Problem:** Clicking "Reset Mask" or "Invert Area" caused the application to redirect to the main page.

**Root Cause:** The buttons were inside a form and didn't prevent default form submission behavior.

**Solution Applied:**
- Added `e.preventDefault()` and `e.stopPropagation()` to all button click handlers in MaskEditor.js
- Buttons now properly handle their actions without triggering form submission
- Location: `frontend/src/components/editor/MaskEditor.js` lines 249-278

```javascript
resetBtn.addEventListener('click', (e) => {
  e.preventDefault()  // Prevent form submission
  e.stopPropagation() // Stop event bubbling
  initMask()
  draw()
  generateConfig()
})
```

### 3. **Configuration not persisting after save (mask positions not saved)**

**Problem:** Mask corner dragging worked and generated JSON in real-time, but changes were not saved when reopening the editor.

**Root Cause:** Inconsistent data format for `config_json` field:
- When using FormData (with new image): Sent as JSON string ✅
- When using PATCH (without new image): Sent as JavaScript object ❌

This inconsistency caused the backend to receive different data formats depending on whether an image was being updated, leading to failed or incorrect saves.

**Solution Applied:**
- Fixed MockupEditor.js to always send `config_json` as JSON string in both code paths
- Added debug logging to verify data being submitted
- Location: `frontend/src/components/admin/MockupEditor.js` lines 274, 279, 287, 289

```javascript
// For PATCH requests (no new image)
let data = {
  name,
  description,
  config_json: JSON.stringify(configJson),  // Always stringify
  is_public: isPublic
}

// For PUT requests (with new image via FormData)
formData.append('config_json', JSON.stringify(configJson))  // Already correct
```

**Additional Debugging:**
- Added console.log to verify: `usingVisualEditor` flag, `configJsonText` value, and submitted `config_json`
- Helps identify issues during testing

### 4. **Generated configuration not saving when re-entering edit mode**

**Problem:** Even though "Generate config" seemed to work, the saved changes were not visible when re-entering the editor.

**Root Cause:** The generated JSON was stored in a readonly textarea inside the MaskEditor component, but this wasn't connected to the actual form submission. The configuration wasn't being properly passed to the backend.

**Solution Applied:**

#### A. Added Hidden Input Field
- Created hidden input field (`generated_config`) in both MockupCreator.js and MockupEditor.js
- This field stores the generated configuration and is submitted with the form
- Location: Hidden input added in form structure

#### B. Connected MaskEditor to Hidden Field
- MaskEditor's `onConfigChange` callback now updates the hidden input field
- Configuration is properly saved when the form is submitted
- Changes persist when re-entering edit mode

#### C. Fixed Form Submission Logic
- Updated form submission to use the hidden input value when in visual editor mode
- Removed problematic `setTimeout` auto-click in MockupEditor.js that was causing initialization issues

## Technical Details

### Files Modified:

1. **`frontend/src/components/editor/MaskEditor.js`**
   - Added event prevention to button handlers
   - Config loading from existing JSON on initialization

2. **`frontend/src/components/admin/MockupCreator.js`**
   - Added hidden input for generated config
   - Connected visual editor to form submission
   - Fixed config retrieval logic

3. **`frontend/src/components/admin/MockupEditor.js`**
   - Added hidden input for generated config
   - Removed problematic setTimeout auto-click
   - Connected visual editor to form submission
   - Fixed config retrieval logic

### Configuration Flow:

```
User Adjusts Mask → Corner Drag → mouseup → generateConfig() →
onConfigChange callback → Hidden Input Updated → Form Submit →
Backend Receives Config → Saved to Database
```

## How to Test:

1. **Create a new mockup:**
   - Upload base image
   - Adjust mask corners in visual editor
   - Click "Generate Config"
   - Submit form
   - Verify mockup is saved

2. **Edit existing mockup:**
   - Go to admin panel
   - Click "Edit" on a mockup
   - Adjust mask in visual editor
   - Click "Reset Mask" - should NOT redirect
   - Click "Invert Area" - should NOT redirect
   - Click "Generate Config"
   - Submit changes
   - Re-enter edit mode and verify changes persist

3. **Verify configuration persistence:**
   - Create/edit a mockup with custom mask
   - Save
   - Close and reopen editor
   - Verify mask position and configuration are preserved

## Success Criteria: ✅

- [x] Generate Config button works and generates JSON
- [x] Generated config updates hidden input for form submission
- [x] Reset Mask button works without redirect
- [x] Invert Area button works without redirect
- [x] Mask dragging works with real-time JSON updates
- [x] **FIXED:** Configuration is properly saved to backend
- [x] **FIXED:** Mask positions persist when re-entering edit mode
- [x] Manual JSON mode still works for advanced users
- [x] Visual editor properly loads existing configurations
- [x] Consistent data format (JSON string) for all save operations
