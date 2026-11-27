'use client';

import { useState, useEffect } from 'react';
import { extensionConfig } from '../extension-config';

export type ExtensionStatus = 'not-installed' | 'installed' | 'checking';

export interface ExtensionInfo {
  status: ExtensionStatus;
  version: string | null;
  isInstalled: boolean;
}

/**
 * Hook to detect if Guidely Chrome Extension is installed
 * 
 * Detection method: Check for localStorage flag set by extension
 * Extension sets: localStorage.setItem('guidely_extension_installed', 'v1.0.0')
 */
export function useExtensionDetection() {
  const [extensionInfo, setExtensionInfo] = useState<ExtensionInfo>({
    status: 'checking',
    version: null,
    isInstalled: false,
  });

  useEffect(() => {
    const checkExtension = () => {
      try {
        // Method 1: Check localStorage (set by extension content script)
        const extensionFlag = localStorage.getItem('guidely_extension_installed');
        
        if (extensionFlag) {
          setExtensionInfo({
            status: 'installed',
            version: extensionFlag,
            isInstalled: true,
          });
          return true;
        }

        // Method 2: Check for custom DOM attribute (set by extension)
        const extensionMarker = document.querySelector('[data-guidely-extension]');
        if (extensionMarker) {
          const version = extensionMarker.getAttribute('data-extension-version') || '1.0.0';
          setExtensionInfo({
            status: 'installed',
            version,
            isInstalled: true,
          });
          return true;
        }

        // Not installed
        setExtensionInfo({
          status: 'not-installed',
          version: null,
          isInstalled: false,
        });
        return false;
      } catch (error) {
        console.error('Extension detection error:', error);
        setExtensionInfo({
          status: 'not-installed',
          version: null,
          isInstalled: false,
        });
        return false;
      }
    };

    // Initial check
    checkExtension();

    // Periodic check (every 5 seconds)
    const interval = setInterval(() => {
      checkExtension();
    }, extensionConfig.detection.checkInterval);

    // Listen for custom event from extension
    const handleExtensionEvent = (event: CustomEvent) => {
      if (event.detail && event.detail.installed) {
        setExtensionInfo({
          status: 'installed',
          version: event.detail.version || '1.0.0',
          isInstalled: true,
        });
      }
    };

    window.addEventListener('guidely-extension-loaded' as any, handleExtensionEvent);

    return () => {
      clearInterval(interval);
      window.removeEventListener('guidely-extension-loaded' as any, handleExtensionEvent);
    };
  }, []);

  return extensionInfo;
}
