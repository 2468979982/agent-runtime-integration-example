import * as fs from 'fs/promises';
import * as path from 'path';
import { Logger } from '../../utils/logger';

/**
 * List Files tool - lists directory contents
 */

// Export metadata
export const metadata = {
  name: 'list_files',
  description: 'List files and subdirectories in a directory. Supports recursive listing.',
  parameters: [
    {
      name: 'path',
      type: 'string',
      description: 'Directory path relative to sandbox directory (default: ".")',
      required: false
    },
    {
      name: 'recursive',
      type: 'boolean',
      description: 'Whether to list files recursively (default: false)',
      required: false
    }
  ]
};

export class FileListerTool {
  private logger: Logger;
  private sandboxDir: string;
  private maxRecursionDepth: number;

  constructor(logger?: Logger, sandboxDir: string = './data', maxRecursionDepth: number = 10) {
    this.logger = logger || new Logger();
    this.sandboxDir = path.resolve(sandboxDir);
    this.maxRecursionDepth = maxRecursionDepth;
  }

  /**
   * Sanitize and validate path to prevent path traversal attacks
   */
  private sanitizePath(userPath: string): string {
    const fullPath = path.resolve(this.sandboxDir, userPath || '.');
    
    // Ensure path is within sandbox directory
    if (!fullPath.startsWith(this.sandboxDir)) {
      throw new Error('Access denied - path outside sandbox directory');
    }
    
    return fullPath;
  }

  /**
   * Execute list files tool
   */
  async execute(args: any): Promise<any> {
    const dirPath = args.path || '.';
    const recursive = args.recursive || false;

    const fullPath = this.sanitizePath(dirPath);
    
    this.logger.info('List files tool executed', { 
      dirPath, 
      fullPath,
      recursive 
    });

    try {
      // Check if directory exists
      await fs.access(fullPath);
      
      // Get directory stats
      const stats = await fs.stat(fullPath);
      
      if (!stats.isDirectory()) {
        throw new Error(`Path is not a directory: ${dirPath}`);
      }
      
      // List files
      const files = await this.listDirectory(fullPath, dirPath, recursive, 0);
      
      this.logger.info('List files tool result', {
        dirPath,
        fileCount: files.length,
        recursive
      });

      return {
        success: true,
        path: dirPath,
        fullPath: fullPath,
        recursive: recursive,
        fileCount: files.length,
        files: files,
        formatted: this.formatFileList(dirPath, files)
      };
    } catch (error: any) {
      this.logger.error('List files tool error', {
        dirPath,
        error: error.message
      });
      
      if (error.code === 'ENOENT') {
        throw new Error(`Directory not found: ${dirPath}`);
      } else if (error.code === 'EACCES') {
        throw new Error(`Permission denied: ${dirPath}`);
      } else {
        throw new Error(`List files error: ${error.message}`);
      }
    }
  }

  /**
   * Recursively list directory contents
   */
  private async listDirectory(fullPath: string, relativePath: string, recursive: boolean, depth: number): Promise<any[]> {
    if (depth > this.maxRecursionDepth) {
      this.logger.warn('Maximum recursion depth reached', { fullPath, depth });
      return [];
    }

    const entries = await fs.readdir(fullPath, { withFileTypes: true });
    const files: any[] = [];

    for (const entry of entries) {
      const entryFullPath = path.join(fullPath, entry.name);
      const entryRelativePath = path.join(relativePath, entry.name);
      
      try {
        const stats = await fs.stat(entryFullPath);
        
        const fileInfo: any = {
          name: entry.name,
          path: entryRelativePath,
          type: entry.isDirectory() ? 'directory' : 'file',
          size: stats.size,
          modified: stats.mtime.toISOString(),
          created: stats.birthtime.toISOString(),
          isDirectory: entry.isDirectory(),
          isFile: entry.isFile()
        };
        
        files.push(fileInfo);
        
        // Recurse into subdirectories if requested
        if (recursive && entry.isDirectory()) {
          const subFiles = await this.listDirectory(
            entryFullPath, 
            entryRelativePath, 
            recursive, 
            depth + 1
          );
          files.push(...subFiles);
        }
      } catch (error: any) {
        this.logger.warn('Error accessing file', {
          path: entryFullPath,
          error: error.message
        });
        // Continue with other files
      }
    }

    return files;
  }

  /**
   * Format file list for display
   */
  private formatFileList(dirPath: string, files: any[]): string {
    let result = `Directory: ${dirPath}\n`;
    result += `Total entries: ${files.length}\n\n`;
    
    if (files.length === 0) {
      result += '(empty)\n';
      return result;
    }

    // Sort: directories first, then files
    const sorted = files.sort((a, b) => {
      if (a.isDirectory && !b.isDirectory) return -1;
      if (!a.isDirectory && b.isDirectory) return 1;
      return a.name.localeCompare(b.name);
    });

    for (const file of sorted) {
      const type = file.isDirectory ? 'D' : 'F';
      const size = file.isDirectory ? '-' : `${file.size} bytes`;
      const modified = new Date(file.modified).toLocaleString();
      result += `${type} ${file.name.padEnd(30)} ${size.padStart(15)}  ${modified}\n`;
    }

    return result;
  }
}
