import * as fs from 'fs/promises';
import * as path from 'path';
import { Logger } from '../../utils/logger';

/**
 * Read File tool - reads file contents with optional line range
 */

// Export metadata
export const metadata = {
  name: 'read_file',
  description: 'Read contents of a file. Supports reading specific line ranges.',
  parameters: [
    {
      name: 'path',
      type: 'string',
      description: 'File path relative to sandbox directory',
      required: true
    },
    {
      name: 'offset',
      type: 'number',
      description: 'Start line number (1-indexed, optional)',
      required: false
    },
    {
      name: 'limit',
      type: 'number',
      description: 'Number of lines to read (optional)',
      required: false
    }
  ]
};

export class FileReaderTool {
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
   * Execute read file tool
   */
  async execute(args: any): Promise<any> {
    const filePath = args.path;
    const offset = args.offset;
    const limit = args.limit;

    if (!filePath || typeof filePath !== 'string') {
      throw new Error('Path is required and must be a string');
    }

    const fullPath = this.sanitizePath(filePath);
    
    this.logger.info('Read file tool executed', { 
      filePath, 
      fullPath,
      offset, 
      limit 
    });

    try {
      // Check if file exists
      await fs.access(fullPath);
      
      // Read file stats
      const stats = await fs.stat(fullPath);
      
      if (!stats.isFile()) {
        throw new Error(`Path is not a file: ${filePath}`);
      }
      
      // Read file content
      const content = await fs.readFile(fullPath, 'utf8');
      
      // Handle line range if specified
      let lines = content.split('\n');
      const totalLines = lines.length;
      
      let startIdx = 0;
      let endIdx = totalLines;
      
      if (offset !== undefined) {
        startIdx = Math.max(0, offset - 1); // Convert to 0-indexed
      }
      
      if (limit !== undefined) {
        endIdx = Math.min(startIdx + limit, totalLines);
      }
      
      const selectedLines = lines.slice(startIdx, endIdx);
      const resultContent = selectedLines.join('\n');
      
      this.logger.info('Read file tool result', {
        filePath,
        totalLines,
        linesRead: selectedLines.length,
        fileSize: stats.size
      });

      return {
        success: true,
        path: filePath,
        fullPath: fullPath,
        content: resultContent,
        totalLines: totalLines,
        linesRead: selectedLines.length,
        startLine: startIdx + 1,
        endLine: endIdx,
        fileSize: stats.size,
        formatted: `File: ${filePath}\nLines: ${startIdx + 1}-${endIdx} of ${totalLines}\nSize: ${stats.size} bytes\n\n${resultContent}`
      };
    } catch (error: any) {
      this.logger.error('Read file tool error', {
        filePath,
        error: error.message
      });
      
      if (error.code === 'ENOENT') {
        throw new Error(`File not found: ${filePath}`);
      } else if (error.code === 'EACCES') {
        throw new Error(`Permission denied: ${filePath}`);
      } else {
        throw new Error(`Read file error: ${error.message}`);
      }
    }
  }
}
