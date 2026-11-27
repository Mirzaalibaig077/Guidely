import InstallExtensionButton from '@/components/InstallExtensionButton';

export default function TestExtensionPage() {
  return (
    <div className="min-h-screen bg-gradient-to-br from-indigo-50 via-white to-purple-50 p-8">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="text-center mb-12">
          <h1 className="text-4xl font-bold text-gray-900 mb-4">
            🎯 Guidely Extension Test
          </h1>
          <p className="text-lg text-gray-600">
            Testing the Install Extension feature
          </p>
        </div>

        {/* Install Button */}
        <div className="bg-white rounded-2xl shadow-lg p-8 mb-8">
          <h2 className="text-2xl font-semibold mb-4">Extension Status</h2>
          <div className="flex items-center justify-between">
            <p className="text-gray-600">
              The button below will detect if the extension is installed
            </p>
            <InstallExtensionButton />
          </div>
        </div>

        {/* Info Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Download Info */}
          <div className="bg-white rounded-xl shadow p-6">
            <h3 className="text-lg font-semibold mb-3 flex items-center gap-2">
              📦 Download Method
            </h3>
            <p className="text-sm text-gray-600">
              Current: Direct Download (.zip file)
            </p>
            <p className="text-xs text-gray-500 mt-2">
              Will transition to Chrome Web Store when published
            </p>
          </div>

          {/* Detection Method */}
          <div className="bg-white rounded-xl shadow p-6">
            <h3 className="text-lg font-semibold mb-3 flex items-center gap-2">
              🔍 Detection Method
            </h3>
            <p className="text-sm text-gray-600">
              Using: localStorage + DOM markers
            </p>
            <p className="text-xs text-gray-500 mt-2">
              Checks every 5 seconds for extension
            </p>
          </div>

          {/* Backend URL */}
          <div className="bg-white rounded-xl shadow p-6">
            <h3 className="text-lg font-semibold mb-3 flex items-center gap-2">
              🔗 Backend URL
            </h3>
            <code className="text-xs bg-gray-100 p-2 rounded block">
              http://localhost:8000/static/downloads/guidely-extension.zip
            </code>
            <a
              href="http://localhost:8000/static/downloads/guidely-extension.zip"
              target="_blank"
              className="text-xs text-indigo-600 hover:underline mt-2 inline-block"
            >
              Test direct download →
            </a>
          </div>

          {/* Version */}
          <div className="bg-white rounded-xl shadow p-6">
            <h3 className="text-lg font-semibold mb-3 flex items-center gap-2">
              📌 Version
            </h3>
            <p className="text-sm text-gray-600">
              Extension: v1.0.0
            </p>
            <p className="text-xs text-gray-500 mt-2">
              Install method: Direct Download
            </p>
          </div>
        </div>

        {/* Testing Steps */}
        <div className="bg-white rounded-2xl shadow-lg p-8 mt-8">
          <h2 className="text-2xl font-semibold mb-6">🧪 Testing Checklist</h2>
          <div className="space-y-3">
            <label className="flex items-start gap-3">
              <input type="checkbox" className="mt-1" />
              <span className="text-gray-700">
                <strong>Step 1:</strong> Click "Install Extension" button
              </span>
            </label>
            <label className="flex items-start gap-3">
              <input type="checkbox" className="mt-1" />
              <span className="text-gray-700">
                <strong>Step 2:</strong> ZIP file should download automatically
              </span>
            </label>
            <label className="flex items-start gap-3">
              <input type="checkbox" className="mt-1" />
              <span className="text-gray-700">
                <strong>Step 3:</strong> Instructions modal should appear
              </span>
            </label>
            <label className="flex items-start gap-3">
              <input type="checkbox" className="mt-1" />
              <span className="text-gray-700">
                <strong>Step 4:</strong> Follow instructions to install extension
              </span>
            </label>
            <label className="flex items-start gap-3">
              <input type="checkbox" className="mt-1" />
              <span className="text-gray-700">
                <strong>Step 5:</strong> Refresh page - button should show "Extension Ready ✓"
              </span>
            </label>
            <label className="flex items-start gap-3">
              <input type="checkbox" className="mt-1" />
              <span className="text-gray-700">
                <strong>Step 6:</strong> Open extension popup - should work
              </span>
            </label>
          </div>
        </div>

        {/* Debug Info */}
        <div className="bg-gray-900 text-green-400 rounded-xl p-6 mt-8 font-mono text-sm">
          <h3 className="text-white font-bold mb-3">🔧 Debug Info</h3>
          <div className="space-y-1">
            <div>• Backend: http://localhost:8000</div>
            <div>• Extension Config: /lib/extension-config.ts</div>
            <div>• Detection Hook: /lib/hooks/useExtensionDetection.ts</div>
            <div>• Component: /components/InstallExtensionButton.tsx</div>
          </div>
        </div>
      </div>
    </div>
  );
}
