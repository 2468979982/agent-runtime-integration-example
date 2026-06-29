import * as fs from 'fs/promises';
import * as path from 'path';
import { Logger } from '../../utils/logger';

/**
 * Delete File tool - deletes files or directories
 */

// Export metadata
export const metadata = {
  name: 'delete_file',
  description: 'Delete a file or directory. For directories, recursion must be explicitly enabled.',
  parameters: [
    {
      name: 'path',
      type: 'string',
      description: 'File or directory path relative to sandbox directory',
      required: true
    },
    {
      name: 'recursive',
      type: 'boolean',
      description: 'If true, recursively delete directories (default: false)',
      required: false
    }
  ]
};

export class FileDeleterTool {
  private logger: Logger;
  private sandboxDir: string;

  constructor(logger?: Logger, sandboxDir: string = './data') {
    this.logger = logger || new Logger();
    this.sandboxDir = path.resolve(sandboxDir);
  }

  /**
   * Sanitize and validate path to prevent path traversal attacks
   */
  private sanitizePath(userPath: string): string {
    const fullPath = path.resolve(this.sandboxDir, userPath);
    
    // Ensure path is within sandbox directory
    if (!fullPath.startsWith(this.sandboxDir)) {
      throw new Error('Access denied - path outside sandbox directory');
    }
    
    // Additional safety: prevent deleting sandbox root itself
    if (fullPath === this.sandboxDir) {
      throw new Error('Cannot delete sandbox root directory');
    }
    
    return fullPath;
  }

  /**
   * Execute delete file tool
   */
  async execute(args: any): Promise<any> {
    const filePath = args.path;
    const recursive = args.recursive || false;

    if (!filePath || typeof filePath !== 'string') {
      throw new Error('Path is required and must be a string');
    }

    const fullPath = this.sanitizePath(filePath);
    
    this.logger.info('Delete file tool executed', { 
      filePath, 
      fullPath,
      recursive 
    });

    try {
      // Check if path exists
      let stats;
      try {
        stats = await fs.stat(fullPath);
      } catch (error: any) {
        if (error.code === 'ENOENT') {
          throw new Error(`File or directory not found: ${filePath}`);
        }
        throw error;
      }
      
      const isDirectory = stats.isDirectory();
      const isFile = stats.isFile();
      
      if (isDirectory && !recursive) {
        // Check if directory is empty
        const entries = await fs.readdir(fullPath);
        if (entries.length > 0) {
          throw new Error(`Directory is not empty. Use recursive=true to delete non-empty directories: ${filePath}`);
        }
      }
      
      // Perform deletion
      if (isDirectory) {
        if (recursive) {
          await fs.rm(fullPath, { recursive: true });
        } else {
          await fs.rmdir(fullPath);
        }
      } else if (isFile) {
        await fs.unlink(fullPath);
      } else {
        throw new Error(`Unknown file type: ${filePath}`);
      }
      
      this.logger.info('Delete file tool result', {
        filePath,
        fullPath,
        isDirectory,
        isFile,
        recursive
      });

      return {
        success: true,
        path: filePath,
        fullPath: fullPath,
        isDirectory: isDirectory,
        isFile: isFile,
        recursive: recursive,
        operation: isDirectory ? 'directory deleted' : 'file deleted',
        formatted: `${isDirectory ? 'Directory' : 'File'} deleted: ${filePath}\nFull path: ${fullPath}`
      };
    } catch (error: any) {
      this.logger.error('Delete file tool error', {
        filePath,
        error: error.message
      });
      
      if (error.code === 'EACCES') {
        throw new Error(`Permission denied: ${filePath}`);
      } else if (error.code === 'ENOTEMPTY' && !recursive) {
        throw new Error(`Directory is not empty. Use recursive=true to delete: ${filePath}`);
      } else {
        throw new Error(`Delete error: ${error.message}`);
      }
    }
  }
}
