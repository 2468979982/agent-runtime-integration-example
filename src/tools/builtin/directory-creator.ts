import * as fs from 'fs/promises';
import * as path from 'path';
import { Logger } from '../../utils/logger';

/**
 * Create Directory tool - creates directories
 */

// Export metadata
export const metadata = {
  name: 'create_directory',
  description: 'Create a new directory. Creates parent directories if they do not exist.',
  parameters: [
    {
      name: 'path',
      type: 'string',
      description: 'Directory path relative to sandbox directory',
      required: true
    }
  ]
};

export class DirectoryCreatorTool {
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
    
    return fullPath;
  }

  /**
   * Execute create directory tool
   */
  async execute(args: any): Promise<any> {
    const dirPath = args.path;

    if (!dirPath || typeof dirPath !== 'string') {
      throw new Error('Path is required and must be a string');
    }

    const fullPath = this.sanitizePath(dirPath);
    
    this.logger.info('Create directory tool executed', { 
      dirPath, 
      fullPath 
    });

    try {
      // Check if path already exists
      let pathExisted = false;
      
      try {
        const stats = await fs.stat(fullPath);
        pathExisted = true;
        
        if (stats.isFile()) {
          throw new Error(`Path already exists as a file: ${dirPath}`);
        } else if (stats.isDirectory()) {
          this.logger.info('Directory already exists', { dirPath });
          return {
            success: true,
            path: dirPath,
            fullPath: fullPath,
            alreadyExisted: true,
            operation: 'none',
            formatted: `Directory already exists: ${dirPath}`
          };
        }
      } catch (error: any) {
        if (error.code === 'ENOENT') {
          // Path doesn't exist, we can create it
        } else {
          // Re-throw the error (including "exists as a file" error)
          throw error;
        }
      }
      
      // Create directory (and parent directories)
      await fs.mkdir(fullPath, { recursive: true });
      
      // Get directory stats after creation
      const stats = await fs.stat(fullPath);
      
      this.logger.info('Create directory tool result', {
        dirPath,
        fullPath,
        created: true
      });

      return {
        success: true,
        path: dirPath,
        fullPath: fullPath,
        alreadyExisted: false,
        operation: 'created',
        createdAt: stats.birthtime.toISOString(),
        formatted: `Directory created: ${dirPath}\nFull path: ${fullPath}`
      };
    } catch (error: any) {
      this.logger.error('Create directory tool error', {
        dirPath,
        error: error.message
      });
      
      if (error.code === 'EACCES') {
        throw new Error(`Permission denied: ${dirPath}`);
      } else if (error.code === 'ENOSPC') {
        throw new Error('No space left on device');
      } else {
        throw new Error(`Create directory error: ${error.message}`);
      }
    }
  }
}
