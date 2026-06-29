import { ToolsConfig, ToolExecutionResult } from '../types';
import { Logger } from '../utils/logger';
import { MCPClient } from './mcp-client';

export class ToolManager {
  private config: ToolsConfig | null = null;
  private builtinToolHandlers: Map<string, (args: any) => Promise<any>> = new Map();
  private builtinToolMetadata: Map<string, any> = new Map(); // 存储工具元数据
  private mcpClients: Map<string, MCPClient> = new Map();
  private logger: Logger;
  private toolStatus: Map<string, 'enabled' | 'disabled'> = new Map(); // 工具状态（启用/禁用）

  constructor(logger?: Logger) {
    this.logger = logger || new Logger();
  }

  /**
   * Load tools from config
   */
  loadTools(config: ToolsConfig): void {
    this.config = config;
    this.logger.info('Tools loaded', {
      mcpServers: config.mcpServers?.length || 0,
      builtinTools: config.builtinTools?.length || 0
    });
  }

  /**
   * Get loaded tools config
   */
  getTools(): ToolsConfig {
    if (!this.config) {
      throw new Error('Tools not loaded. Call loadTools() first.');
    }
    return this.config;
  }

  /**
   * Get tool definitions in OpenAI format
   */
  getToolDefinitions(): any[] {
    const definitions: any[] = [];
    
    // DEBUG: Log the current state
    console.log('[DEBUG] ToolManager.getToolDefinitions() called');
    console.log('[DEBUG] this.config:', this.config ? {
      builtinToolsCount: this.config.builtinTools?.length || 0,
      builtinToolsNames: this.config.builtinTools?.map(t => t.name) || []
    } : null);
    console.log('[DEBUG] this.builtinToolMetadata size:', this.builtinToolMetadata.size);
    console.log('[DEBUG] this.builtinToolMetadata keys:', Array.from(this.builtinToolMetadata.keys()));

    // 从配置加载的工具（向后兼容）
    if (this.config && this.config.builtinTools) {
      console.log('[DEBUG] Adding tools from config:', this.config.builtinTools.map(t => t.name));
      for (const tool of this.config.builtinTools) {
        definitions.push({
          type: 'function',
          function: {
            name: tool.name,
            description: tool.description,
            parameters: {
              type: 'object',
              properties: this.convertParametersToJsonSchema(tool.parameters),
              required: tool.parameters.filter(p => p.required).map(p => p.name)
            }
          }
        });
      }
    }

    // 从程序化注册加载的工具（新方式）
    for (const [name, metadata] of this.builtinToolMetadata.entries()) {
      // 避免重复（如果工具同时存在于配置和程序化注册中）
      console.log('[DEBUG] Checking programmatic tool:', name);
      if (this.config && this.config.builtinTools && this.config.builtinTools.some(t => t.name === name)) {
        this.logger.debug(`Tool ${name} already added from config, skipping programmatic registration`);
        console.log('[DEBUG] Skipping duplicate tool:', name);
        continue;
      }
      
      console.log('[DEBUG] Adding programmatic tool:', name);

      definitions.push({
        type: 'function',
        function: {
          name: metadata.name,
          description: metadata.description,
          parameters: {
            type: 'object',
            properties: this.convertParametersToJsonSchema(metadata.parameters),
            required: metadata.parameters.filter((p: any) => p.required).map((p: any) => p.name)
          }
        }
      });
    }

    // Add MCP tools (would need to fetch from MCP server)
    // For now, just add placeholders
    if (this.config && this.config.mcpServers) {
      for (const server of this.config.mcpServers) {
        // In a real implementation, you would fetch tool definitions from the MCP server
        this.logger.debug(`MCP server ${server.name} tools would be added here`);
      }
    }

    console.log('[DEBUG] Final tool definitions count:', definitions.length);
    console.log('[DEBUG] Final tool definitions:', definitions.map(d => d.function.name));
    
    return definitions;
  }

  /**
   * Execute a tool
   */
  async executeTool(name: string, args: any): Promise<ToolExecutionResult> {
    this.logger.info(`Executing tool: ${name}`, { args });

    try {
      // Check if it's a builtin tool
      if (this.builtinToolHandlers.has(name)) {
        const handler = this.builtinToolHandlers.get(name)!;
        const result = await handler(args);
        return {
          success: true,
          result
        };
      }

      // Check if it's an MCP tool (format: server-name/tool-name)
      if (name.includes('/')) {
        const [serverName, toolName] = name.split('/');
        if (this.mcpClients.has(serverName)) {
          const client = this.mcpClients.get(serverName)!;
          const result = await client.callTool(toolName, args);
          return {
            success: true,
            result
          };
        }
      }

      // Tool not found
      this.logger.error(`Tool not found: ${name}`);
      return {
        success: false,
        error: `Tool ${name} not found`
      };
    } catch (error: any) {
      this.logger.error(`Tool execution failed: ${name}`, { error: error.message });
      return {
        success: false,
        error: error.message || 'Tool execution failed'
      };
    }
  }

  /**
   * Register a builtin tool handler (程序化注册)
   * @param name 工具名称
   * @param handler 工具执行器
   * @param metadata 工具元数据（名称、描述、参数）
   */
  registerBuiltinTool(name: string, handler: (args: any) => Promise<any>, metadata?: any): void {
    this.logger.info(`Registering builtin tool: ${name}`);
    this.builtinToolHandlers.set(name, handler);
    
    // 存储元数据（如果提供）
    if (metadata) {
      this.builtinToolMetadata.set(name, metadata);
      this.logger.info(`Tool metadata stored for: ${name}`, { metadata });
    }
  }

  /**
   * Register an MCP client for a server
   */
  registerMCPClient(serverName: string, client: MCPClient): void {
    this.logger.info(`Registering MCP client for server: ${serverName}`);
    this.mcpClients.set(serverName, client);
  }

  /**
   * Convert tool parameters to JSON Schema
   */
  private convertParametersToJsonSchema(parameters: any[]): Record<string, any> {
    const properties: Record<string, any> = {};
    
    if (!parameters || !Array.isArray(parameters)) {
      return properties;
    }

    for (const param of parameters) {
      properties[param.name] = {
        type: param.type || 'string',
        description: param.description || ''
      };
    }

    return properties;
  }

  /**
   * Validate tool arguments against parameters
   */
  private validateArgs(toolName: string, args: any, parameters: any[]): string[] {
    const errors: string[] = [];

    if (!parameters || !Array.isArray(parameters)) {
      return errors;
    }

    for (const param of parameters) {
      if (param.required && !(param.name in args)) {
        errors.push(`Missing required parameter: ${param.name}`);
      }
    }

    return errors;
  }

  /**
   * Get list of registered tool names
   */
  getRegisteredToolNames(): string[] {
    const names: string[] = [];

    // Add builtin tools
    for (const name of this.builtinToolHandlers.keys()) {
      names.push(name);
    }

    // Add MCP tools
    for (const [serverName, client] of this.mcpClients.entries()) {
      // In a real implementation, you would get tool names from the client
      this.logger.debug(`MCP server ${serverName} tools would be listed here`);
    }

    return names;
  }

  /**
   * Clear all tools
   */
  clearTools(): void {
    this.config = null;
    this.builtinToolHandlers.clear();
    this.builtinToolMetadata.clear();
    this.mcpClients.clear();
    this.toolStatus.clear();
    this.logger.info('All tools cleared');
  }

  // ==================== 动态技能管理 ====================

  /**
   * 添加新技能（动态注册）
   * @param name 技能名称
   * @param metadata 技能元数据（名称、描述、参数）
   * @param handler 技能执行器
   */
  addSkill(name: string, metadata: any, handler: (args: any) => Promise<any>): void {
    this.logger.info(`Adding skill: ${name}`);
    
    // 注册工具执行器
    this.builtinToolHandlers.set(name, handler);
    
    // 存储元数据
    this.builtinToolMetadata.set(name, metadata);
    
    // 默认启用
    this.toolStatus.set(name, 'enabled');
    
    this.logger.info(`Skill ${name} added successfully`);
  }

  /**
   * 删除技能（动态注销）
   * @param name 技能名称
   * @returns 是否删除成功
   */
  removeSkill(name: string): boolean {
    this.logger.info(`Removing skill: ${name}`);
    
    // 检查技能是否存在
    if (!this.builtinToolHandlers.has(name)) {
      this.logger.warn(`Skill ${name} not found`);
      return false;
    }
    
    // 注销工具执行器
    this.builtinToolHandlers.delete(name);
    
    // 删除元数据
    this.builtinToolMetadata.delete(name);
    
    // 删除状态
    this.toolStatus.delete(name);
    
    this.logger.info(`Skill ${name} removed successfully`);
    return true;
  }

  /**
   * 启用技能
   * @param name 技能名称
   * @returns 是否启用成功
   */
  enableSkill(name: string): boolean {
    this.logger.info(`Enabling skill: ${name}`);
    
    if (!this.builtinToolHandlers.has(name)) {
      this.logger.warn(`Skill ${name} not found`);
      return false;
    }
    
    this.toolStatus.set(name, 'enabled');
    this.logger.info(`Skill ${name} enabled`);
    return true;
  }

  /**
   * 禁用技能
   * @param name 技能名称
   * @returns 是否禁用成功
   */
  disableSkill(name: string): boolean {
    this.logger.info(`Disabling skill: ${name}`);
    
    if (!this.builtinToolHandlers.has(name)) {
      this.logger.warn(`Skill ${name} not found`);
      return false;
    }
    
    this.toolStatus.set(name, 'disabled');
    this.logger.info(`Skill ${name} disabled`);
    return true;
  }

  /**
   * 获取技能信息
   * @param name 技能名称
   * @returns 技能信息（元数据 + 状态）
   */
  getSkillInfo(name: string): any | null {
    if (!this.builtinToolMetadata.has(name)) {
      return null;
    }
    
    const metadata = this.builtinToolMetadata.get(name);
    const status = this.toolStatus.get(name) || 'enabled';
    
    return {
      name,
      ...metadata,
      status
    };
  }

  /**
   * 列出所有技能
   * @returns 技能列表（包括元数据 + 状态）
   */
  listSkills(): any[] {
    const skills: any[] = [];
    
    // 从程序化注册加载的技能
    for (const [name, metadata] of this.builtinToolMetadata.entries()) {
      const status = this.toolStatus.get(name) || 'enabled';
      skills.push({
        name,
        ...metadata,
        status
      });
    }
    
    // 从配置加载的技能（向后兼容）
    if (this.config && this.config.builtinTools) {
      for (const tool of this.config.builtinTools) {
        // 避免重复
        if (!skills.some(s => s.name === tool.name)) {
          const status = this.toolStatus.get(tool.name) || 'enabled';
          skills.push({
            name: tool.name,
            description: tool.description,
            parameters: tool.parameters,
            status
          });
        }
      }
    }
    
    return skills;
  }

  /**
   * 获取启用的技能定义（OpenAI 格式）
   * 重写 getToolDefinitions()，过滤禁用的技能
   */
  getEnabledToolDefinitions(): any[] {
    const definitions: any[] = [];
    
    // 从程序化注册加载的技能（只包括启用的）
    for (const [name, metadata] of this.builtinToolMetadata.entries()) {
      const status = this.toolStatus.get(name) || 'enabled';
      
      // 跳过禁用的技能
      if (status === 'disabled') {
        this.logger.debug(`Skipping disabled skill: ${name}`);
        continue;
      }
      
      definitions.push({
        type: 'function',
        function: {
          name: metadata.name,
          description: metadata.description,
          parameters: {
            type: 'object',
            properties: this.convertParametersToJsonSchema(metadata.parameters),
            required: metadata.parameters.filter((p: any) => p.required).map((p: any) => p.name)
          }
        }
      });
    }
    
    // 从配置加载的技能（只包括启用的）
    if (this.config && this.config.builtinTools) {
      for (const tool of this.config.builtinTools) {
        const status = this.toolStatus.get(tool.name) || 'enabled';
        
        // 跳过禁用的技能
        if (status === 'disabled') {
          this.logger.debug(`Skipping disabled tool from config: ${tool.name}`);
          continue;
        }
        
        // 避免重复
        if (definitions.some(d => d.function.name === tool.name)) {
          continue;
        }
        
        definitions.push({
          type: 'function',
          function: {
            name: tool.name,
            description: tool.description,
            parameters: {
              type: 'object',
              properties: this.convertParametersToJsonSchema(tool.parameters),
              required: tool.parameters.filter((p: any) => p.required).map((p: any) => p.name)
            }
          }
        });
      }
    }
    
    return definitions;
  }
}
