"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AgentRuntime = void 0;
exports.default = createAgentRuntime;
const config_loader_1 = require("./src/core/config-loader");
const llm_connector_1 = require("./src/core/llm-connector");
const tool_manager_1 = require("./src/core/tool-manager");
const session_manager_1 = require("./src/core/session-manager");
const mcp_client_1 = require("./src/core/mcp-client");
const skill_loader_1 = require("./src/core/skill-loader");
const logger_1 = require("./src/utils/logger");
// Import builtin tool classes
const file_reader_1 = require("./src/tools/builtin/file-reader");
const file_writer_1 = require("./src/tools/builtin/file-writer");
const file_editor_1 = require("./src/tools/builtin/file-editor");
const file_lister_1 = require("./src/tools/builtin/file-lister");
const directory_creator_1 = require("./src/tools/builtin/directory-creator");
const file_deleter_1 = require("./src/tools/builtin/file-deleter");
class AgentRuntime {
    constructor(logger) {
        this.initialized = false;
        this.loadedSkills = new Map();
        this.builtinSkills = []; // 🆕 Builtin skills list
        this.logger = logger || logger_1.defaultLogger;
        this.configLoader = new config_loader_1.ConfigLoader();
        this.toolManager = new tool_manager_1.ToolManager(this.logger);
        this.sessionManager = new session_manager_1.SessionManager({ maxHistoryLength: 100, sessionTTL: 3600 }, this.logger);
    }
    /**
     * Initialize the agent runtime
     */
    async initialize(agentConfigPath, toolsConfigPath, promptConfigPath) {
        this.logger.info('Initializing Agent Runtime...');
        try {
            // Load configurations
            const agentConfig = this.configLoader.loadAgentConfig(agentConfigPath);
            const toolsConfig = this.configLoader.loadToolsConfig(toolsConfigPath);
            this.promptConfig = this.configLoader.loadPromptConfig(promptConfigPath);
            // Initialize LLM connector
            this.llmConnector = new llm_connector_1.LLMConnector(agentConfig.llm, this.logger);
            // Load tools
            this.toolManager.loadTools(toolsConfig);
            // Initialize MCP clients
            for (const server of toolsConfig.mcpServers) {
                const mcpClient = new mcp_client_1.MCPClient(server.name, server.url, this.logger);
                this.toolManager.registerMCPClient(server.name, mcpClient);
            }
            // Register builtin tools
            this.registerBuiltinTools();
            // Load document-based skills (from skills/ folder)
            await this.loadDocumentSkills(agentConfig);
            // 🆕 Read builtinSkills from config
            this.builtinSkills = agentConfig.skills?.builtinSkills || [];
            this.logger.info(`Loaded builtin skills: ${this.builtinSkills.join(', ') || 'none'}`);
            // Register skill reference tools
            this.registerSkillReferenceTools();
            this.initialized = true;
            this.logger.info('Agent Runtime initialized successfully');
        }
        catch (error) {
            this.logger.error('Failed to initialize Agent Runtime', { error: error.message });
            throw error;
        }
    }
    /**
     * Chat with the agent
     */
    async chat(sessionId, userMessage, tools, options) {
        // DEBUG: Use console.error() to guarantee output
        console.error('[DEBUG ERROR] AgentRuntime.chat() START - sessionId:', sessionId);
        console.error('[DEBUG ERROR] userMessage:', userMessage);
        console.error('[DEBUG ERROR] tools parameter:', tools ? 'provided (' + tools.length + ' tools)' : 'NOT provided');
        // Ensure tools is always an array (never undefined)
        tools = tools || [];
        if (!this.initialized) {
            throw new Error('Agent Runtime not initialized. Call initialize() first.');
        }
        this.logger.info(`Processing chat request for session: ${sessionId}`);
        try {
            // Get or create session
            let session;
            try {
                session = this.sessionManager.getSession(sessionId);
            }
            catch (error) {
                // Session doesn't exist, create it
                session = this.sessionManager.createSession(sessionId);
            }
            // Add user message to session
            const userMsg = {
                role: 'user',
                content: userMessage
            };
            this.sessionManager.addMessage(sessionId, userMsg);
            // Get conversation history
            const history = this.sessionManager.getSessionHistory(sessionId);
            // Get tool definitions (use provided tools or builtin tools)
            let toolDefinitions = tools && tools.length > 0 ? tools : this.toolManager.getToolDefinitions();
            // 🆕 Add builtin SKILL descriptions
            const builtinSkillDefinitions = this.getBuiltinSkillDefinitions();
            toolDefinitions = [...toolDefinitions, ...builtinSkillDefinitions];
            // DEBUG: Log tool definitions being used (USE console.error())
            console.error('[DEBUG ERROR] toolDefinitions count:', toolDefinitions.length);
            console.error('[DEBUG ERROR] toolDefinitions names:', toolDefinitions.map(t => t.function.name));
            try {
                const fs = require('fs');
                const logPath = 'C:\\temp\\tool-definitions-debug.json';
                fs.writeFileSync(logPath, JSON.stringify({
                    timestamp: new Date().toISOString(),
                    toolDefinitionsCount: toolDefinitions.length,
                    toolDefinitionsNames: toolDefinitions.map((t) => t.function.name),
                    toolDefinitions: toolDefinitions
                }, null, 2));
                console.error('[DEBUG ERROR] Tool definitions written to:', logPath);
            }
            catch (error) {
                console.error('[DEBUG ERROR] Failed to write tool definitions:', error.message);
            }
            // Call LLM
            this.logger.info('Calling LLM API', {
                sessionId,
                messageCount: history.length,
                hasTools: toolDefinitions.length > 0
            });
            // DEBUG: Log before LLM call
            console.log('[DEBUG] About to call llmConnector.chat() with toolDefinitions:', toolDefinitions.length > 0 ? 'YES' : 'NO');
            console.log('[DEBUG] toolDefinitions names:', toolDefinitions.map(t => t.function.name));
            // Print full request details for debugging (write to file)
            try {
                const requestDetails = {
                    timestamp: new Date().toISOString(),
                    sessionId,
                    messageCount: history.length,
                    hasTools: tools.length > 0,
                    tools: tools.length > 0 ? tools : undefined
                };
                const fs = require('fs');
                const logPath = 'C:\\temp\\agent-runtime-request-debug.json';
                fs.writeFileSync(logPath, JSON.stringify(requestDetails, null, 2));
                this.logger.info(`Request details written to: ${logPath}`);
            }
            catch (error) {
                this.logger.error('Failed to write request details', { error: error.message });
            }
            // FIX: Pass toolDefinitions to LLM, not tools parameter
            let llmResponse = await this.llmConnector.chat(history, toolDefinitions.length > 0 ? toolDefinitions : undefined);
            console.log('[DEBUG] llmResponse received:', JSON.stringify({
                hasContent: !!llmResponse.content,
                contentPreview: llmResponse.content?.substring(0, 100),
                hasToolCalls: !!llmResponse.toolCalls,
                toolCallsCount: llmResponse.toolCalls?.length || 0
            }));
            // Save tool calls from the first LLM response
            const initialToolCalls = llmResponse.toolCalls;
            console.log('[DEBUG] initialToolCalls:', JSON.stringify(initialToolCalls));
            // Handle tool calls if present
            if (llmResponse.toolCalls && llmResponse.toolCalls.length > 0) {
                console.log('[DEBUG] Tool calls detected, count:', llmResponse.toolCalls.length);
                console.log('[DEBUG] options?.autoExecuteTools:', options?.autoExecuteTools);
                // If autoExecuteTools is false or undefined, return tool_calls without executing
                if (options?.autoExecuteTools === false || options?.autoExecuteTools === undefined) {
                    this.logger.info(`Returning tool_calls without execution (autoExecuteTools: ${options?.autoExecuteTools})`);
                    // Add assistant message with tool_calls to session
                    const assistantMsgWithToolCalls = {
                        role: 'assistant',
                        content: llmResponse.content || '',
                        toolCalls: llmResponse.toolCalls
                    };
                    this.sessionManager.addMessage(sessionId, assistantMsgWithToolCalls);
                    return {
                        content: llmResponse.content,
                        toolCalls: llmResponse.toolCalls,
                        usage: llmResponse.usage
                    };
                }
                // Otherwise, auto-execute tools (when autoExecuteTools is true)
                this.logger.info('Auto-executing tools (autoExecuteTools: true)');
                llmResponse = await this.handleToolCalls(sessionId, llmResponse);
                // DO NOT preserve toolCalls in the final response when auto-executed
                // The tools have been executed, so we should return the final answer with finish_reason: 'stop'
                // Only preserve toolCalls if you want the CLIENT to execute them (which is not the case here)
                llmResponse.toolCalls = undefined; // Clear toolCalls from response
                console.log('[DEBUG] Cleared toolCalls from final response (auto-executed)');
            }
            // Add assistant response to session
            const assistantMsg = {
                role: 'assistant',
                content: llmResponse.content
            };
            this.sessionManager.addMessage(sessionId, assistantMsg);
            this.logger.info(`Chat request completed for session: ${sessionId}`);
            this.logger.info('Final response', {
                hasToolCalls: !!llmResponse.toolCalls,
                toolCallsCount: llmResponse.toolCalls?.length || 0,
                content: llmResponse.content?.substring(0, 100)
            });
            return llmResponse;
        }
        catch (error) {
            this.logger.error(`Chat request failed for session: ${sessionId}`, {
                error: error.message
            });
            throw error;
        }
    }
    /**
     * Handle tool calls from LLM response
     */
    async handleToolCalls(sessionId, llmResponse) {
        if (!llmResponse.toolCalls) {
            return llmResponse;
        }
        this.logger.info(`Handling ${llmResponse.toolCalls.length} tool calls`);
        // Execute all tool calls
        for (const toolCall of llmResponse.toolCalls) {
            const toolName = toolCall.function.name;
            const toolArgs = JSON.parse(toolCall.function.arguments);
            this.logger.debug(`Executing tool: ${toolName}`, { args: toolArgs });
            const toolResult = await this.toolManager.executeTool(toolName, toolArgs);
            // Add tool call and result to session
            const toolCallMsg = {
                role: 'assistant',
                content: '',
                toolCalls: [toolCall]
            };
            this.sessionManager.addMessage(sessionId, toolCallMsg);
            const toolResultMsg = {
                role: 'tool',
                content: JSON.stringify(toolResult.result || toolResult.error),
                toolCallId: toolCall.id
            };
            this.sessionManager.addMessage(sessionId, toolResultMsg);
        }
        // Get updated history and call LLM again
        const updatedHistory = this.sessionManager.getSessionHistory(sessionId);
        const finalResponse = await this.llmConnector.chat(updatedHistory);
        this.logger.info('Tool calls handled successfully');
        return finalResponse;
    }
    /**
     * Continue chat with tool results (two-step flow)
     */
    async continueChat(sessionId, toolResults, tools) {
        if (!this.initialized) {
            throw new Error('Agent Runtime not initialized. Call initialize() first.');
        }
        this.logger.info(`Continuing chat for session: ${sessionId} with ${toolResults.length} tool results`);
        try {
            // Add tool results to session
            for (const tr of toolResults) {
                const toolResultMsg = {
                    role: 'tool',
                    content: tr.result,
                    toolCallId: tr.toolCallId
                };
                this.sessionManager.addMessage(sessionId, toolResultMsg);
            }
            // Get updated history and call LLM again
            const updatedHistory = this.sessionManager.getSessionHistory(sessionId);
            const finalResponse = await this.llmConnector.chat(updatedHistory);
            // Add final assistant response to session
            const assistantMsg = {
                role: 'assistant',
                content: finalResponse.content
            };
            this.sessionManager.addMessage(sessionId, assistantMsg);
            this.logger.info(`Chat continued successfully for session: ${sessionId}`);
            return {
                content: finalResponse.content,
                toolCalls: finalResponse.toolCalls || [],
                usage: finalResponse.usage
            };
        }
        catch (error) {
            this.logger.error(`Failed to continue chat for session: ${sessionId}`, {
                error: error.message
            });
            throw error;
        }
    }
    /**
     * Load document-based skills from skills/ folder
     */
    async loadDocumentSkills(agentConfig) {
        try {
            // Get skills folder path from config
            const skillsFolder = agentConfig.skills?.skillsFolder || './skills';
            const autoLoadSkills = agentConfig.skills?.autoLoadSkills !== false;
            if (!autoLoadSkills) {
                this.logger.info('Auto-load skills is disabled');
                return;
            }
            this.logger.info('Loading document-based skills...');
            this.skillLoader = new skill_loader_1.SkillLoader(skillsFolder, this.logger);
            const skills = this.skillLoader.loadSkills();
            // Store loaded skills
            for (const skill of skills) {
                this.loadedSkills.set(skill.slug, skill);
            }
            this.logger.info(`Loaded ${skills.length} document-based skills`);
        }
        catch (error) {
            this.logger.error('Failed to load document-based skills', { error: error.message });
        }
    }
    /**
     * Register skill reference tools (search_skills, get_skill_content)
     */
    registerSkillReferenceTools() {
        this.logger.info('Registering skill reference tools...');
        // Register search_skills tool
        const searchSkillsMetadata = {
            name: 'search_skills',
            description: 'Search loaded skills by keyword. Use this to find relevant skills before using them.',
            parameters: [
                {
                    name: 'keyword',
                    type: 'string',
                    description: 'Keyword to search for in skill name, description, or content',
                    required: true
                }
            ]
        };
        this.toolManager.registerBuiltinTool('search_skills', async (args) => {
            const keyword = args.keyword;
            if (!keyword) {
                throw new Error('Keyword is required');
            }
            const results = this.skillLoader?.searchSkills(keyword) || [];
            return {
                keyword,
                count: results.length,
                skills: results.map(skill => ({
                    slug: skill.slug,
                    name: skill.skillMetadata.name,
                    description: skill.skillMetadata.description
                }))
            };
        }, searchSkillsMetadata);
        // Register get_skill_content tool
        const getSkillContentMetadata = {
            name: 'get_skill_content',
            description: 'Get the full content of a specific skill. Use this after finding a skill with search_skills.',
            parameters: [
                {
                    name: 'slug',
                    type: 'string',
                    description: 'Skill slug (folder name)',
                    required: true
                }
            ]
        };
        this.toolManager.registerBuiltinTool('get_skill_content', async (args) => {
            const slug = args.slug;
            if (!slug) {
                throw new Error('Skill slug is required');
            }
            const skill = this.skillLoader?.getSkill(slug);
            if (!skill) {
                throw new Error(`Skill ${slug} not found`);
            }
            return {
                slug: skill.slug,
                name: skill.skillMetadata.name,
                description: skill.skillMetadata.description,
                content: skill.content,
                metadata: skill.metadata
            };
        }, getSkillContentMetadata);
        // Register list_skill_references tool
        const listSkillReferencesMetadata = {
            name: 'list_skill_references',
            description: 'List all reference files in a skill. Use this to discover available reference documents.',
            parameters: [
                {
                    name: 'skillSlug',
                    type: 'string',
                    description: 'Skill slug (folder name)',
                    required: true
                }
            ]
        };
        this.toolManager.registerBuiltinTool('list_skill_references', async (args) => {
            const skillSlug = args.skillSlug;
            if (!skillSlug) {
                throw new Error('Skill slug is required');
            }
            const references = this.skillLoader?.listSkillReferences(skillSlug) || [];
            return {
                skillSlug,
                count: references.length,
                references
            };
        }, listSkillReferencesMetadata);
        // Register get_skill_reference tool
        const getSkillReferenceMetadata = {
            name: 'get_skill_reference',
            description: 'Get the content of a specific reference file in a skill.',
            parameters: [
                {
                    name: 'skillSlug',
                    type: 'string',
                    description: 'Skill slug (folder name)',
                    required: true
                },
                {
                    name: 'referencePath',
                    type: 'string',
                    description: 'Path to reference file (relative to references/ folder)',
                    required: true
                }
            ]
        };
        this.toolManager.registerBuiltinTool('get_skill_reference', async (args) => {
            const skillSlug = args.skillSlug;
            const referencePath = args.referencePath;
            if (!skillSlug) {
                throw new Error('Skill slug is required');
            }
            if (!referencePath) {
                throw new Error('Reference path is required');
            }
            const content = this.skillLoader?.getSkillReference(skillSlug, referencePath);
            if (!content) {
                throw new Error(`Reference file not found: ${referencePath}`);
            }
            return {
                skillSlug,
                referencePath,
                content
            };
        }, getSkillReferenceMetadata);
        // Register list_skill_scripts tool
        const listSkillScriptsMetadata = {
            name: 'list_skill_scripts',
            description: 'List all script files in a skill. Use this to discover available scripts.',
            parameters: [
                {
                    name: 'skillSlug',
                    type: 'string',
                    description: 'Skill slug (folder name)',
                    required: true
                }
            ]
        };
        this.toolManager.registerBuiltinTool('list_skill_scripts', async (args) => {
            const skillSlug = args.skillSlug;
            if (!skillSlug) {
                throw new Error('Skill slug is required');
            }
            const scripts = this.skillLoader?.listSkillScripts(skillSlug) || [];
            return {
                skillSlug,
                count: scripts.length,
                scripts
            };
        }, listSkillScriptsMetadata);
        // Register get_skill_script tool
        const getSkillScriptMetadata = {
            name: 'get_skill_script',
            description: 'Get the content of a specific script file in a skill.',
            parameters: [
                {
                    name: 'skillSlug',
                    type: 'string',
                    description: 'Skill slug (folder name)',
                    required: true
                },
                {
                    name: 'scriptPath',
                    type: 'string',
                    description: 'Path to script file (relative to scripts/ folder)',
                    required: true
                }
            ]
        };
        this.toolManager.registerBuiltinTool('get_skill_script', async (args) => {
            const skillSlug = args.skillSlug;
            const scriptPath = args.scriptPath;
            if (!skillSlug) {
                throw new Error('Skill slug is required');
            }
            if (!scriptPath) {
                throw new Error('Script path is required');
            }
            const content = this.skillLoader?.getSkillScript(skillSlug, scriptPath);
            if (!content) {
                throw new Error(`Script file not found: ${scriptPath}`);
            }
            return {
                skillSlug,
                scriptPath,
                content
            };
        }, getSkillScriptMetadata);
        this.logger.info('Skill reference tools registered (search_skills, get_skill_content, list_skill_references, get_skill_reference, list_skill_scripts, get_skill_script)');
    }
    /**
     * Register builtin tools
     */
    registerBuiltinTools() {
        const path = require('path');
        const fs = require('fs');
        // Read sandbox dir from config file
        let sandboxDir = './data';
        try {
            const configPath = path.join(process.cwd(), 'config/agent-config.json');
            const configContent = fs.readFileSync(configPath, 'utf8');
            const config = JSON.parse(configContent);
            if (config.tools && config.tools.sandboxDir) {
                sandboxDir = config.tools.sandboxDir;
            }
        }
        catch (error) {
            this.logger.warn('Failed to read sandboxDir from config, using default', { error });
        }
        // Register calculator tool
        const calculatorPath = path.join(__dirname, 'src/tools/builtin/calculator');
        const calculatorModule = require(calculatorPath);
        const { CalculatorTool } = calculatorModule;
        const calculatorMetadata = calculatorModule.metadata;
        const calculator = new CalculatorTool(this.logger);
        this.toolManager.registerBuiltinTool('calculator', async (args) => {
            return await calculator.execute(args);
        }, calculatorMetadata);
        // Register get_current_time tool
        const getTimePath = path.join(__dirname, 'src/tools/builtin/get-current-time');
        const getTimeModule = require(getTimePath);
        const { GetCurrentTimeTool } = getTimeModule;
        const getTimeMetadata = getTimeModule.metadata;
        const getTime = new GetCurrentTimeTool(this.logger);
        this.toolManager.registerBuiltinTool('get_current_time', async (args) => {
            return await getTime.execute(args);
        }, getTimeMetadata);
        // Register read_file tool
        const fileReader = new file_reader_1.FileReaderTool(this.logger, sandboxDir);
        this.toolManager.registerBuiltinTool('read_file', async (args) => {
            return await fileReader.execute(args);
        }, require(path.join(__dirname, 'src/tools/builtin/file-reader')).metadata);
        // Register write_file tool
        const fileWriter = new file_writer_1.FileWriterTool(this.logger, sandboxDir);
        this.toolManager.registerBuiltinTool('write_file', async (args) => {
            return await fileWriter.execute(args);
        }, require(path.join(__dirname, 'src/tools/builtin/file-writer')).metadata);
        // Register edit_file tool
        const fileEditor = new file_editor_1.FileEditorTool(this.logger, sandboxDir);
        this.toolManager.registerBuiltinTool('edit_file', async (args) => {
            return await fileEditor.execute(args);
        }, require(path.join(__dirname, 'src/tools/builtin/file-editor')).metadata);
        // Register list_files tool
        const fileLister = new file_lister_1.FileListerTool(this.logger, sandboxDir);
        this.toolManager.registerBuiltinTool('list_files', async (args) => {
            return await fileLister.execute(args);
        }, require(path.join(__dirname, 'src/tools/builtin/file-lister')).metadata);
        // Register create_directory tool
        const dirCreator = new directory_creator_1.DirectoryCreatorTool(this.logger, sandboxDir);
        this.toolManager.registerBuiltinTool('create_directory', async (args) => {
            return await dirCreator.execute(args);
        }, require(path.join(__dirname, 'src/tools/builtin/directory-creator')).metadata);
        // Register delete_file tool
        const fileDeleter = new file_deleter_1.FileDeleterTool(this.logger, sandboxDir);
        this.toolManager.registerBuiltinTool('delete_file', async (args) => {
            return await fileDeleter.execute(args);
        }, require(path.join(__dirname, 'src/tools/builtin/file-deleter')).metadata);
        this.logger.info('Builtin tools registered (using proper implementations)', {
            tools: ['calculator', 'get_current_time', 'read_file', 'write_file', 'edit_file', 'list_files', 'create_directory', 'delete_file']
        });
    }
    /**
     * Get all document-based skills (from skills/ folder)
     * This returns actual Skill objects, not tools
     */
    getAllSkills() {
        if (!this.skillLoader) {
            this.logger.warn('SkillLoader not initialized');
            return [];
        }
        const skills = this.skillLoader.getAllSkills();
        // DEBUG: Log what we're returning
        console.error('[DEBUG] getAllSkills() called');
        console.error('[DEBUG] skills count:', skills.length);
        console.error('[DEBUG] skills:', skills.map(s => s.slug));
        // Convert to API-friendly format
        const result = skills.map(skill => ({
            slug: skill.slug,
            name: skill.skillMetadata.name,
            description: skill.skillMetadata.description,
            status: 'enabled',
            hasReferences: this.hasReferencesFolder(skill.slug),
            hasScripts: this.hasScriptsFolder(skill.slug)
        }));
        console.error('[DEBUG] returning:', JSON.stringify(result).substring(0, 200));
        return result;
    }
    // ==================== 🆕 Builtin Skills Management ====================
    /**
     * Set builtin skills list (for hot-reload)
     */
    setBuiltinSkills(skills) {
        this.builtinSkills = skills;
        this.logger.info(`Updated builtin skills: ${skills.join(', ')}`);
    }
    /**
     * Get builtin skills list
     */
    getBuiltinSkills() {
        return this.builtinSkills;
    }
    /**
     * Get builtin SKILL definitions (for LLM tools parameter)
     */
    getBuiltinSkillDefinitions() {
        if (!this.skillLoader) {
            return [];
        }
        const skills = this.skillLoader.getSkillsBySlugs(this.builtinSkills);
        // Convert to OpenAI tool format
        return skills.map(skill => ({
            type: 'function',
            function: {
                name: skill.name,
                description: this.buildSkillToolDescription(skill),
                parameters: {
                    type: 'object',
                    properties: {},
                    required: []
                }
            }
        }));
    }
    /**
     * Build enhanced description for skill tools
     * Explains to the LLM how to use the skill
     */
    buildSkillToolDescription(skill) {
        const slug = skill.name.replace('skill_', ''); // Extract slug from tool name
        let description = `📚 SKILL AVAILABLE: ${skill.name}\n\n`;
        description += `This skill is available for use. To use it:\n`;
        description += `1. Call 'get_skill_content' tool with parameter: {\"slug\": \"${slug}\"}\n`;
        description += `2. Read the returned SKILL.md content carefully\n`;
        description += `3. Follow the instructions in the skill content to help the user\n\n`;
        description += `Original skill description:\n${skill.description}\n\n`;
        description += `⚠️ IMPORTANT: This tool (${skill.name}) does NOT execute the skill. `;
        description += `You MUST call 'get_skill_content' first to read the skill content.`;
        return description;
    }
    /**
     * Check if skill has references folder
     */
    hasReferencesFolder(slug) {
        if (!this.skillLoader)
            return false;
        const references = this.skillLoader.listSkillReferences(slug);
        return references.length > 0;
    }
    /**
     * Check if skill has scripts folder
     */
    hasScriptsFolder(slug) {
        if (!this.skillLoader)
            return false;
        const scripts = this.skillLoader.listSkillScripts(slug);
        return scripts.length > 0;
    }
    /**
     * Get all registered tools (from ToolManager)
     * This returns Tool objects with metadata
     */
    getAllTools() {
        return this.toolManager.listSkills();
    }
    /**
     * Get session history
     */
    getSessionHistory(sessionId) {
        return this.sessionManager.getSessionHistory(sessionId);
    }
    /**
     * Clear session
     */
    clearSession(sessionId) {
        this.sessionManager.clearSession(sessionId);
    }
    /**
     * Delete session
     */
    deleteSession(sessionId) {
        this.sessionManager.deleteSession(sessionId);
    }
    /**
     * Get all session IDs
     */
    getAllSessions() {
        return this.sessionManager.getAllSessionIds();
    }
    // ==================== 技能管理 API ====================
    /**
     * 添加新技能（动态注册）
     * @param name 技能名称
     * @param metadata 技能元数据（名称、描述、参数）
     * @param handler 技能执行器
     */
    addSkill(name, metadata, handler) {
        this.logger.info(`Adding skill via AgentRuntime: ${name}`);
        this.toolManager.addSkill(name, metadata, handler);
        this.logger.info(`Skill ${name} added successfully`);
    }
    /**
     * 删除技能（动态注销）
     * @param name 技能名称
     * @returns 是否删除成功
     */
    removeSkill(name) {
        this.logger.info(`Removing skill via AgentRuntime: ${name}`);
        return this.toolManager.removeSkill(name);
    }
    /**
     * 启用技能
     * @param name 技能名称
     * @returns 是否启用成功
     */
    enableSkill(name) {
        this.logger.info(`Enabling skill via AgentRuntime: ${name}`);
        return this.toolManager.enableSkill(name);
    }
    /**
     * 禁用技能
     * @param name 技能名称
     * @returns 是否禁用成功
     */
    disableSkill(name) {
        this.logger.info(`Disabling skill via AgentRuntime: ${name}`);
        return this.toolManager.disableSkill(name);
    }
    /**
     * 获取技能信息
     * @param name 技能名称
     * @returns 技能信息（元数据 + 状态）
     */
    getSkillInfo(name) {
        return this.toolManager.getSkillInfo(name);
    }
    /**
     * 列出所有技能
     * @returns 技能列表（包括元数据 + 状态）
     */
    listSkills() {
        return this.toolManager.listSkills();
    }
    /**
     * 获取技能完整内容（包括 SKILL.md 文档）
     * @param slug 技能 slug
     * @returns 技能完整信息（包括文档内容）
     */
    getSkillContent(slug) {
        const skill = this.loadedSkills.get(slug);
        if (!skill) {
            return null;
        }
        return {
            slug: skill.slug,
            name: skill.skillMetadata.name,
            description: skill.skillMetadata.description,
            content: skill.content,
            fullContent: skill.fullContent,
            metadata: skill.metadata,
            skillMetadata: skill.skillMetadata
        };
    }
    // ==================== 按需加载技能参考文档和脚本 ====================
    /**
     * 列出技能的所有参考文档
     * @param slug 技能 slug
     * @returns 参考文档路径列表
     */
    listSkillReferences(slug) {
        if (!this.skillLoader) {
            this.logger.warn('SkillLoader not initialized');
            return [];
        }
        return this.skillLoader.listSkillReferences(slug);
    }
    /**
     * 获取技能参考文档的内容
     * @param slug 技能 slug
     * @param referencePath 参考文档路径（相对于 references/ 文件夹）
     * @returns 文档内容
     */
    getSkillReference(slug, referencePath) {
        if (!this.skillLoader) {
            this.logger.warn('SkillLoader not initialized');
            throw new Error('SkillLoader not initialized');
        }
        return this.skillLoader.getSkillReference(slug, referencePath);
    }
    /**
     * 列出技能的所有脚本文件
     * @param slug 技能 slug
     * @returns 脚本文件路径列表
     */
    listSkillScripts(slug) {
        if (!this.skillLoader) {
            this.logger.warn('SkillLoader not initialized');
            return [];
        }
        return this.skillLoader.listSkillScripts(slug);
    }
    /**
     * 获取技能脚本文件的内容
     * @param slug 技能 slug
     * @param scriptPath 脚本文件路径（相对于 scripts/ 文件夹）
     * @returns 脚本内容
     */
    getSkillScript(slug, scriptPath) {
        if (!this.skillLoader) {
            this.logger.warn('SkillLoader not initialized');
            throw new Error('SkillLoader not initialized');
        }
        return this.skillLoader.getSkillScript(slug, scriptPath);
    }
    /**
     * Destroy - cleanup resources
     */
    destroy() {
        this.sessionManager.destroy();
        this.logger.info('Agent Runtime destroyed');
    }
}
exports.AgentRuntime = AgentRuntime;
// Export default instance creator
async function createAgentRuntime(agentConfigPath, toolsConfigPath, promptConfigPath, logger) {
    const agent = new AgentRuntime(logger);
    await agent.initialize(agentConfigPath, toolsConfigPath, promptConfigPath);
    return agent;
}
