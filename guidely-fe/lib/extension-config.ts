/**
 * Extension Configuration
 * 
 * This config controls the extension installation flow
 * Switch from 'direct' to 'webstore' when published on Chrome Web Store
 */

export interface ExtensionConfig {
  phase: 'direct' | 'webstore' | 'hybrid';
  direct: {
    enabled: boolean;
    downloadUrl: string;
    version: string;
  };
  webstore: {
    enabled: boolean;
    extensionId: string | null;
    storeUrl: string | null;
  };
  detection: {
    checkInterval: number;
  };
}

export const extensionConfig: ExtensionConfig = {
  // Current phase: direct download
  // Change to 'webstore' after Chrome Web Store approval
  phase: 'direct',
  
  // Direct download settings (Current)
  direct: {
    enabled: true,
    downloadUrl: 'http://localhost:8000/static/downloads/guidely-extension.zip',
    version: '1.0.0',
  },
  
  // Web Store settings (Future - after publication)
  webstore: {
    enabled: false,
    extensionId: null, // Will be populated after Chrome Web Store approval
    storeUrl: null, // Will be: https://chrome.google.com/webstore/detail/YOUR_EXTENSION_ID
  },
  
  // Extension detection settings
  detection: {
    checkInterval: 5000, // Check every 5 seconds
  },
};

/**
 * Get the active download/install URL based on current phase
 */
export function getInstallUrl(): string {
  if (extensionConfig.phase === 'webstore' && extensionConfig.webstore.enabled) {
    return extensionConfig.webstore.storeUrl || extensionConfig.direct.downloadUrl;
  }
  return extensionConfig.direct.downloadUrl;
}

/**
 * Get installation method
 */
export function getInstallMethod(): 'direct' | 'webstore' {
  if (extensionConfig.phase === 'webstore' && extensionConfig.webstore.enabled) {
    return 'webstore';
  }
  return 'direct';
}
