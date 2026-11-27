'use client';

import { useState } from 'react';
import { useExtensionDetection } from '@/lib/hooks/useExtensionDetection';
import { getInstallUrl, getInstallMethod } from '@/lib/extension-config';

export default function InstallExtensionButton() {
  const extensionInfo = useExtensionDetection();
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [showInstructions, setShowInstructions] = useState(false);

  const handleInstallClick = () => {
    // First show confirmation modal (info about extension)
    setShowConfirmation(true);
  };

  const handleConfirmInstall = () => {
    const method = getInstallMethod();
    const url = getInstallUrl();

    // Close confirmation modal
    setShowConfirmation(false);

    if (method === 'webstore') {
      // Open Chrome Web Store in new tab
      window.open(url, '_blank');
    } else {
      // Direct download method
      // Trigger download
      const link = document.createElement('a');
      link.href = url;
      link.download = 'guidely-extension.zip';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      // Show installation instructions
      setShowInstructions(true);
    }
  };

  // Show different states based on extension status
  if (extensionInfo.status === 'checking') {
    return (
      <button
        disabled
        className="flex items-center gap-2 px-4 py-2 bg-gray-100 text-gray-400 rounded-lg cursor-not-allowed"
      >
        <svg className="animate-spin h-4 w-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
        </svg>
        Checking...
      </button>
    );
  }

  if (extensionInfo.isInstalled) {
    return (
      <div className="flex items-center gap-2 px-4 py-2 bg-green-50 text-green-700 rounded-lg border border-green-200">
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        <span className="font-medium">Extension Ready</span>
        {extensionInfo.version && (
          <span className="text-xs text-green-600">v{extensionInfo.version}</span>
        )}
      </div>
    );
  }

  return (
    <>
      <button
        onClick={handleInstallClick}
        className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-medium rounded-lg transition-colors shadow-sm hover:shadow-md"
      >
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
        </svg>
        Install Extension
      </button>

      {/* Confirmation Modal (Shows First) */}
      {showConfirmation && (
        <ConfirmationModal 
          onConfirm={handleConfirmInstall}
          onCancel={() => setShowConfirmation(false)}
        />
      )}

      {/* Installation Instructions Modal (Shows After Download) */}
      {showInstructions && (
        <InstallInstructionsModal onClose={() => setShowInstructions(false)} />
      )}
    </>
  );
}

// Confirmation Modal Component (Shows First - Before Download)
function ConfirmationModal({ onConfirm, onCancel }: { onConfirm: () => void; onCancel: () => void }) {
  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4 animate-fade-in">
      <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl transform animate-scale-in">
        {/* Header with Icon */}
        <div className="p-6 border-b border-gray-100">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-2xl flex items-center justify-center flex-shrink-0">
              <svg className="w-8 h-8 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4" />
              </svg>
            </div>
            <div>
              <h2 className="text-xl font-bold text-gray-900">Install Guidely Extension</h2>
              <p className="text-sm text-gray-500 mt-1">Chrome Extension for Screen Recording</p>
            </div>
          </div>
        </div>

        {/* Content */}
        <div className="p-6 space-y-4">
          {/* What is it */}
          <div>
            <h3 className="text-sm font-semibold text-gray-900 mb-2 flex items-center gap-2">
              <span className="text-indigo-600">📋</span> What is this?
            </h3>
            <p className="text-sm text-gray-600 leading-relaxed">
              Guidely extension helps you <strong>record screen interactions</strong> and automatically generate 
              step-by-step guides with screenshots and videos.
            </p>
          </div>

          {/* Features */}
          <div>
            <h3 className="text-sm font-semibold text-gray-900 mb-2 flex items-center gap-2">
              <span className="text-indigo-600">✨</span> Key Features
            </h3>
            <ul className="space-y-2 text-sm text-gray-600">
              <li className="flex items-start gap-2">
                <span className="text-green-500 mt-0.5">✓</span>
                <span>One-click screen recording</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-green-500 mt-0.5">✓</span>
                <span>Automatic step capture with screenshots</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-green-500 mt-0.5">✓</span>
                <span>AI-powered descriptions (English & Arabic)</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-green-500 mt-0.5">✓</span>
                <span>Beautiful guide generation</span>
              </li>
            </ul>
          </div>

          {/* Privacy Notice */}
          <div className="bg-blue-50 border border-blue-100 rounded-lg p-3">
            <p className="text-xs text-blue-800 flex items-start gap-2">
              <svg className="w-4 h-4 flex-shrink-0 mt-0.5" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clipRule="evenodd" />
              </svg>
              <span>
                <strong>Privacy:</strong> Your recordings are stored locally on your device. 
                Backend sync is optional and secure.
              </span>
            </p>
          </div>

          {/* Installation Info */}
          <div className="bg-gray-50 border border-gray-200 rounded-lg p-3">
            <p className="text-xs text-gray-600 flex items-start gap-2">
              <svg className="w-4 h-4 flex-shrink-0 mt-0.5 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <span>
                Extension will be downloaded as a ZIP file. You'll need to install it manually 
                (takes ~2 minutes with our step-by-step guide).
              </span>
            </p>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-6 bg-gray-50 rounded-b-2xl border-t border-gray-100 flex gap-3">
          <button
            onClick={onCancel}
            className="flex-1 px-4 py-2.5 bg-white border border-gray-300 text-gray-700 font-medium rounded-lg hover:bg-gray-50 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            className="flex-1 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-medium rounded-lg transition-colors shadow-sm flex items-center justify-center gap-2"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
            Yes, Download Extension
          </button>
        </div>
      </div>

      <style jsx>{`
        @keyframes fade-in {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes scale-in {
          from { transform: scale(0.95); opacity: 0; }
          to { transform: scale(1); opacity: 1; }
        }
        .animate-fade-in {
          animation: fade-in 0.2s ease-out;
        }
        .animate-scale-in {
          animation: scale-in 0.3s ease-out;
        }
      `}</style>
    </div>
  );
}

// Installation Instructions Modal Component (Shows After Download)
function InstallInstructionsModal({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl">
        {/* Header */}
        <div className="sticky top-0 bg-gradient-to-r from-indigo-600 to-purple-600 text-white p-6 rounded-t-2xl">
          <div className="flex items-center justify-between">
            <h2 className="text-2xl font-bold flex items-center gap-2">
              🎯 Install Guidely Extension
            </h2>
            <button
              onClick={onClose}
              className="text-white hover:text-gray-200 transition-colors"
            >
              <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
          <p className="mt-2 text-indigo-100">Follow these simple steps to get started</p>
        </div>

        {/* Steps */}
        <div className="p-6 space-y-6">
          {/* Step 1 */}
          <div className="flex gap-4">
            <div className="flex-shrink-0 w-8 h-8 bg-indigo-600 text-white rounded-full flex items-center justify-center font-bold">
              1
            </div>
            <div className="flex-1">
              <h3 className="font-semibold text-gray-900 mb-2">Extract the ZIP file</h3>
              <p className="text-gray-600 mb-3">
                Locate the downloaded <code className="bg-gray-100 px-2 py-1 rounded text-sm">guidely-extension.zip</code> file
              </p>
              <div className="bg-gray-50 p-3 rounded-lg border border-gray-200">
                <p className="text-sm text-gray-700">
                  💡 <strong>Tip:</strong> Right-click → Extract All → Choose a location (e.g., Desktop)
                </p>
              </div>
            </div>
          </div>

          {/* Step 2 */}
          <div className="flex gap-4">
            <div className="flex-shrink-0 w-8 h-8 bg-indigo-600 text-white rounded-full flex items-center justify-center font-bold">
              2
            </div>
            <div className="flex-1">
              <h3 className="font-semibold text-gray-900 mb-2">Open Chrome Extensions Page</h3>
              <p className="text-gray-600 mb-3">
                In Chrome browser, type in the address bar:
              </p>
              <div className="bg-gray-900 text-green-400 p-4 rounded-lg font-mono text-sm flex items-center justify-between group">
                <span>chrome://extensions/</span>
                <button
                  onClick={() => {
                    navigator.clipboard.writeText('chrome://extensions/');
                    alert('✅ Copied! Now paste it in Chrome address bar');
                  }}
                  className="ml-3 px-3 py-1 bg-gray-800 hover:bg-gray-700 text-gray-300 text-xs rounded transition-colors"
                  title="Copy to clipboard"
                >
                  📋 Copy
                </button>
              </div>
              <p className="mt-2 text-xs text-gray-500">
                💡 Tip: Copy the URL above and paste it in Chrome's address bar
              </p>
            </div>
          </div>

          {/* Step 3 */}
          <div className="flex gap-4">
            <div className="flex-shrink-0 w-8 h-8 bg-indigo-600 text-white rounded-full flex items-center justify-center font-bold">
              3
            </div>
            <div className="flex-1">
              <h3 className="font-semibold text-gray-900 mb-2">Enable Developer Mode</h3>
              <p className="text-gray-600 mb-3">
                Toggle the <strong>"Developer mode"</strong> switch in the top-right corner
              </p>
              <div className="bg-yellow-50 p-3 rounded-lg border border-yellow-200">
                <p className="text-sm text-yellow-800">
                  ⚠️ This is safe and required for manual installation
                </p>
              </div>
            </div>
          </div>

          {/* Step 4 */}
          <div className="flex gap-4">
            <div className="flex-shrink-0 w-8 h-8 bg-indigo-600 text-white rounded-full flex items-center justify-center font-bold">
              4
            </div>
            <div className="flex-1">
              <h3 className="font-semibold text-gray-900 mb-2">Load Unpacked Extension</h3>
              <p className="text-gray-600 mb-3">
                Click <strong>"Load unpacked"</strong> button (top-left)
              </p>
              <p className="text-gray-600">
                Select the extracted <code className="bg-gray-100 px-2 py-1 rounded text-sm">guidely-extension</code> folder
              </p>
            </div>
          </div>

          {/* Step 5 */}
          <div className="flex gap-4">
            <div className="flex-shrink-0 w-8 h-8 bg-green-600 text-white rounded-full flex items-center justify-center font-bold">
              ✓
            </div>
            <div className="flex-1">
              <h3 className="font-semibold text-gray-900 mb-2">Done! 🎉</h3>
              <p className="text-gray-600 mb-3">
                The Guidely extension icon should now appear in your Chrome toolbar
              </p>
              <div className="bg-green-50 p-3 rounded-lg border border-green-200">
                <p className="text-sm text-green-800">
                  💡 <strong>Tip:</strong> Pin the extension for easy access (Extensions icon → Pin)
                </p>
              </div>
            </div>
          </div>

          {/* Troubleshooting */}
          <div className="mt-8 pt-6 border-t border-gray-200">
            <h3 className="font-semibold text-gray-900 mb-3">⚙️ Troubleshooting</h3>
            <div className="space-y-2 text-sm text-gray-600">
              <p>• <strong>Can't find Developer mode?</strong> Look in the top-right corner of chrome://extensions/</p>
              <p>• <strong>Load unpacked button disabled?</strong> Make sure Developer mode is ON</p>
              <p>• <strong>Extension not showing?</strong> Click the Extensions puzzle icon in toolbar</p>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="sticky bottom-0 bg-gray-50 p-4 rounded-b-2xl border-t border-gray-200 flex justify-between items-center">
          <p className="text-sm text-gray-500">
            Need help? Contact support@guidely.com
          </p>
          <button
            onClick={onClose}
            className="px-6 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-medium rounded-lg transition-colors"
          >
            Got it!
          </button>
        </div>
      </div>
    </div>
  );
}
