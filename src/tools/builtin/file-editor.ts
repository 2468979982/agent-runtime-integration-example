import * as fs from 'fs/promises';
import * as path from 'path';
import { Logger } from '../../utils/logger';

/**
 * Edit File tool - makes precise edits to files
 */

// Export metadata
export const metadata = {
  name: 'edit_file',
  description: 'Edit a file by replacing specific text segments. Supports multiple edits in one operation.',
  parameters: [
    {
      name: 'path',
      type: 'string',
      description: 'File path relative to sandbox directory',
      required: true
    },
    {
      name: 'edits',
      type: 'array',
      description: 'Array of edit operations, each with oldText and newText',
      required: true
    }
  ]
};

export class FileEditorTool {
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
   * Execute edit file tool
   */
  async execute(args: any): Promise<any> {
    const filePath = args.path;
    const edits = args.edits;

    if (!filePath || typeof filePath !== 'string') {
      throw new Error('Path is required and must be a string');
    }

    if (!edits || !Array.isArray(edits) || edits.length === 0) {
      throw new Error('Edits array is required and must contain at least one edit operation');
    }

    // Validate each edit operation
    for (let i = 0; i < edits.length; i++) {
      const edit = edits[i];
      if (!edit.oldText && edit.oldText !== '') {
        throw new Error(`Edit ${i + 1}: oldText is required`);
      }
      if (edit.newText === undefined || edit.newText === null) {
        throw new Error(`Edit ${i + 1}: newText is required`);
      }
    }

    const fullPath = this.sanitizePath(filePath);
    
    this.logger.info('Edit file tool executed', { 
      filePath, 
      fullPath,
      editCount: edits.length 
    });

    try {
      // Check if file exists
      await fs.access(fullPath);
      
      // Read current file content
      let content = await fs.readFile(fullPath, 'utf8');
      const originalContent = content;
      let totalReplacements = 0;
      
      // Apply each edit
      for (let i = 0; i < edits.length; i++) {
        const edit = edits[i];
        const oldText = edit.oldText;
        const newText = edit.newText;
        
        // Count occurrences before replacement
        const occurrences = (content.match(new RegExp(escapeRegExp(oldText), 'g')) || []).length;
        
        if (occurrences === 0) {
          this.logger.warn('Edit operation found no matches', {
            filePath,
            editIndex: i,
            oldText: oldText.substring(0, 50)
          });
        }
        
        // Replace all occurrences
        content = content.split(oldText).join(newText);
        totalReplacements += occurrences;
        
        this.logger.debug('Edit operation applied', {
          filePath,
          editIndex: i,
          occurrences,
          oldTextLength: oldText.length,
          newTextLength: newText.length
        });
      }
      
      // Write back to file if changes were made
      if (content !== originalContent) {
        await fs.writeFile(fullPath, content, 'utf8');
      }
      
      // Get file stats after editing
      const stats = await fs.stat(fullPath);
      
      this.logger.info('Edit file tool result', {
        filePath,
        editCount: edits.length,
        totalReplacements,
        fileSize: stats.size,
        changesMade: content !== originalContent
      });

      return {
        success: true,
        path: filePath,
        fullPath: fullPath,
        editCount: edits.length,
        totalReplacements: totalReplacements,
        changesMade: content !== originalContent,
        fileSize: stats.size,
        formatted: `File edited: ${filePath}\nEdits applied: ${edits.length}\nTotal replacements: ${totalReplacements}\nFile size: ${stats.size} bytes`
      };
    } catch (error: any) {
      this.logger.error('Edit file tool error', {
        filePath,
        error: error.message
      });
      
      if (error.code === 'ENOENT') {
        throw new Error(`File not found: ${filePath}`);
      } else if (error.code === 'EACCES') {
        throw new Error(`Permission denied: ${filePath}`);
      } else {
        throw new Error(`Edit file error: ${error.message}`);
      }
    }
  }
}

/**
 * Helper function to escape special regex characters
 */
function escapeRegExp(string: string): string {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
