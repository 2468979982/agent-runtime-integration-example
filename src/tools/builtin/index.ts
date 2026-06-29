// Export all built-in tools
export { CalculatorTool } from './calculator';
export { GetCurrentTimeTool } from './get-current-time';
export { FileReaderTool } from './file-reader';
export { FileWriterTool } from './file-writer';
export { FileEditorTool } from './file-editor';
export { FileListerTool } from './file-lister';
export { DirectoryCreatorTool } from './directory-creator';
export { FileDeleterTool } from './file-deleter';

// Tool factory function
import { CalculatorTool } from './calculator';
import { GetCurrentTimeTool } from './get-current-time';
import { FileReaderTool } from './file-reader';
import { FileWriterTool } from './file-writer';
import { FileEditorTool } from './file-editor';
import { FileListerTool } from './file-lister';
import { DirectoryCreatorTool } from './directory-creator';
import { FileDeleterTool } from './file-deleter';
import { Logger } from '../../utils/logger';
import { ToolManager } from '../../core/tool-manager';

export function registerBuiltinTools(toolManager: ToolManager, logger?: Logger, sandboxDir?: string): void {
  const log = logger || new Logger();
  const sandbox = sandboxDir || './data';

  // Register calculator tool
  const calculator = new CalculatorTool(log);
  toolManager.registerBuiltinTool('calculator', async (args: any) => {
    return await calculator.execute(args);
  }, require('./calculator').metadata);

  // Register get_current_time tool
  const getTime = new GetCurrentTimeTool(log);
  toolManager.registerBuiltinTool('get_current_time', async (args: any) => {
    return await getTime.execute(args);
  }, require('./get-current-time').metadata);

  // Register read_file tool
  const fileReader = new FileReaderTool(log, sandbox);
  toolManager.registerBuiltinTool('read_file', async (args: any) => {
    return await fileReader.execute(args);
  }, require('./file-reader').metadata);

  // Register write_file tool
  const fileWriter = new FileWriterTool(log, sandbox);
  toolManager.registerBuiltinTool('write_file', async (args: any) => {
    return await fileWriter.execute(args);
  }, require('./file-writer').metadata);

  // Register edit_file tool
  const fileEditor = new FileEditorTool(log, sandbox);
  toolManager.registerBuiltinTool('edit_file', async (args: any) => {
    return await fileEditor.execute(args);
  }, require('./file-editor').metadata);

  // Register list_files tool
  const fileLister = new FileListerTool(log, sandbox);
  toolManager.registerBuiltinTool('list_files', async (args: any) => {
    return await fileLister.execute(args);
  }, require('./file-lister').metadata);

  // Register create_directory tool
  const dirCreator = new DirectoryCreatorTool(log, sandbox);
  toolManager.registerBuiltinTool('create_directory', async (args: any) => {
    return await dirCreator.execute(args);
  }, require('./directory-creator').metadata);

  // Register delete_file tool
  const fileDeleter = new FileDeleterTool(log, sandbox);
  toolManager.registerBuiltinTool('delete_file', async (args: any) => {
    return await fileDeleter.execute(args);
  }, require('./file-deleter').metadata);

  log.info('Built-in tools registered', {
    tools: [
      'calculator',
      'get_current_time',
      'read_file',
      'write_file',
      'edit_file',
      'list_files',
      'create_directory',
      'delete_file'
    ],
    sandboxDir: sandbox
  });
}
