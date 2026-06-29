import * as fs from 'fs/promises';
import * as path from 'path';
import { Logger } from '../../utils/logger';

/**
 * Write File tool - creates or overwrites files
 */

// Export metadata
export const metadata = {
  name: 'write_file',
  description: 'Create a new file or overwrite an existing file with specified content.',
  parameters: [
    {
      name: 'path',
      type: 'string',
      description: 'File path relative to sandbox directory',
      required: true
    },
    {
      name: 'content',
      type: 'string',
      description: 'File content to write',
      required: true
    },
    {
      name: 'encoding',
      type: 'string',
      description: 'File encoding (default: utf8)',
      required: false
    }
  ]
};

export class FileWriterTool {
  private logger: Logger;
  private sandboxDir: string;
  private maxFileSize: number;

  constructor(logger?: Logger, sandboxDir: string = './data', maxFileSize: number = 10 * 1024 * 1024) {
    this.logger = logger || new Logger();
    this.sandboxDir = path.resolve(sandboxDir);
    this.maxFileSize = maxFileSize; // 10MB default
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
   * Execute write file tool
   */
  async execute(args: any): Promise<any> {
    const filePath = args.path;
    const content = args.content;
    const encoding = args.encoding || 'utf8';

    if (!filePath || typeof filePath !== 'string') {
      throw new Error('Path is required and must be a string');
    }

    if (content === undefined || content === null) {
      throw new Error('Content is required');
    }

    const fullPath = this.sanitizePath(filePath);
    
    this.logger.info('Write file tool executed', { 
      filePath, 
      fullPath,
      contentLength: content.length,
      encoding 
    });

    try {
      // Check file size limit
      const contentBuffer = Buffer.from(content, encoding);
      if (contentBuffer.length > this.maxFileSize) {
        throw new Error(`File size exceeds maximum limit of ${this.maxFileSize} bytes`);
      }

      // Ensure parent directory exists
      const parentDir = path.dirname(fullPath);
      await fs.mkdir(parentDir, { recursive: true });
      
      // Check if file already exists
      let fileExisted = false;
      try {
        await fs.access(fullPath);
        fileExisted = true;
      } catch (e) {
        // File doesn't exist, that's okay
      }
      
      // Write file
      await fs.writeFile(fullPath, content, encoding);
      
      // Get file stats after writing
      const stats = await fs.stat(fullPath);
      
      this.logger.info('Write file tool result', {
        filePath,
        fileExisted,
        fileSize: stats.size,
        encoding
      });

      return {
        success: true,
        path: filePath,
        fullPath: fullPath,
        fileExisted: fileExisted,
        fileSize: stats.size,
        encoding: encoding,
        operation: fileExisted ? 'overwritten' : 'created',
        formatted: `File ${fileExisted ? 'overwritten' : 'created'}: ${filePath}\nSize: ${stats.size} bytes\nEncoding: ${encoding}`
      };
    } catch (error: any) {
      this.logger.error('Write file tool error', {
        filePath,
        error: error.message
      });
      
      if (error.code === 'EACCES') {
        throw new Error(`Permission denied: ${filePath}`);
      } else if (error.code === 'ENOSPC') {
        throw new Error('No space left on device');
      } else {
        throw new Error(`Write file error: ${error.message}`);
      }
    }
  }
}
