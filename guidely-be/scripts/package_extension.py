"""
Package Chrome Extension for Distribution

This script creates a clean ZIP file of the Guidely extension
for direct download distribution.
"""

import os
import shutil
import zipfile
from pathlib import Path
from datetime import datetime

def package_extension():
    """Package Chrome extension for distribution"""
    
    print("=" * 60)
    print("🎯 Guidely Extension Packager")
    print("=" * 60)
    
    # Paths
    script_dir = Path(__file__).parent
    backend_dir = script_dir.parent
    extension_dir = backend_dir.parent / "guidely-extension"
    output_dir = backend_dir / "static" / "downloads"
    output_file = output_dir / "guidely-extension.zip"
    
    # Verify extension directory exists
    if not extension_dir.exists():
        print(f"❌ Error: Extension directory not found: {extension_dir}")
        return False
    
    # Create downloads directory
    print(f"\n📁 Creating output directory: {output_dir}")
    output_dir.mkdir(parents=True, exist_ok=True)
    
    # Files and folders to exclude
    exclude_patterns = [
        '.git',
        '.github',
        '.playwright-mcp',
        'node_modules',
        '__pycache__',
        '.DS_Store',
        'Thumbs.db',
        '.env',
        '.vscode',
        '*.log',
        'generate_icons.py',
        '*.md',  # Documentation files
        'supademo-*.png',  # Example images
        'TESTING_GUIDE.md',
        'BACKEND_INTEGRATION.md',
    ]
    
    def should_exclude(path: str) -> bool:
        """Check if path should be excluded"""
        path_obj = Path(path)
        path_parts = path_obj.parts
        path_name = path_obj.name
        
        for pattern in exclude_patterns:
            # Check if pattern in path parts
            if pattern in path_parts:
                return True
            # Check exact name match
            if pattern == path_name:
                return True
            # Check wildcard patterns
            if pattern.startswith('*.'):
                extension = pattern[1:]
                if path_name.endswith(extension):
                    return True
        
        return False
    
    # Count files
    total_files = 0
    included_files = 0
    
    print(f"\n📦 Scanning extension directory...")
    print(f"📂 Source: {extension_dir}")
    
    # Remove old ZIP if exists
    if output_file.exists():
        print(f"🗑️  Removing old package: {output_file.name}")
        output_file.unlink()
    
    # Create ZIP
    print(f"\n📦 Creating package: {output_file.name}")
    print("─" * 60)
    
    with zipfile.ZipFile(output_file, 'w', zipfile.ZIP_DEFLATED) as zipf:
        for root, dirs, files in os.walk(extension_dir):
            # Filter directories in-place (don't descend into excluded dirs)
            dirs[:] = [d for d in dirs if not should_exclude(os.path.join(root, d))]
            
            for file in files:
                total_files += 1
                file_path = os.path.join(root, file)
                
                if should_exclude(file_path):
                    continue
                
                # Add to ZIP with relative path
                arcname = os.path.relpath(file_path, extension_dir.parent)
                zipf.write(file_path, arcname)
                included_files += 1
                
                # Show progress for important files
                relative_path = os.path.relpath(file_path, extension_dir)
                if any(x in relative_path for x in ['manifest.json', 'service-worker.js', 'popup.html']):
                    print(f"  ✓ {relative_path}")
    
    # Get file size
    file_size_bytes = output_file.stat().st_size
    file_size_mb = file_size_bytes / (1024 * 1024)
    file_size_kb = file_size_bytes / 1024
    
    # Summary
    print("─" * 60)
    print(f"\n✅ Package created successfully!")
    print(f"\n📊 Statistics:")
    print(f"   • Total files scanned: {total_files}")
    print(f"   • Files included: {included_files}")
    print(f"   • Files excluded: {total_files - included_files}")
    print(f"   • Package size: {file_size_mb:.2f} MB ({file_size_kb:.2f} KB)")
    print(f"\n📁 Output location:")
    print(f"   {output_file}")
    print(f"\n🔗 Download URL (when server running):")
    print(f"   http://localhost:8000/static/downloads/guidely-extension.zip")
    print(f"\n🎉 Ready for distribution!")
    print("=" * 60)
    
    return True

if __name__ == "__main__":
    try:
        success = package_extension()
        exit(0 if success else 1)
    except Exception as e:
        print(f"\n❌ Error: {e}")
        import traceback
        traceback.print_exc()
        exit(1)
