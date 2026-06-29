import express from 'express';
import cors from 'cors';
import { AgentRuntime } from './agent-runtime';
import { defaultLogger } from '../src/utils/logger';
import * as path from 'path';
require('dotenv').config();

const app = express();
const PORT = parseInt(process.env.PORT || '3000', 10);

// Middleware
app.use(cors());
app.use(express.json());

// Initialize Agent Runtime
let agent: AgentRuntime;

async function initializeAgent() {
  const logger = defaultLogger;
  agent = new AgentRuntime(logger);
  
  // Config paths relative to the application root
  const configDir = path.join(__dirname, '../config');
  
  await agent.initialize(
    path.join(configDir, 'agent-config.json'),
    path.join(configDir, 'tools-config.json'),
    path.join(configDir, 'prompt-config.json')
  );
  
  logger.info('Agent Runtime initialized successfully');
}

// ==================== API Endpoints ====================

/**
 * POST /api/chat - 聊天端点
 */
app.post('/api/chat', async (req, res) => {
  try {
    const { message, sessionId } = req.body;

    if (!message || !sessionId) {
      return res.status(400).json({
        error: 'Missing required fields: message and sessionId'
      });
    }

    const response = await agent.chat(sessionId, message);
    
    res.json({
      success: true,
      data: response
    });
  } catch (error: any) {
    res.status(500).json({
      success: false,
      error: error.message || 'Internal server error'
    });
  }
});

/**
 * GET /api/sessions - 获取所有会话
 */
app.get('/api/sessions', (req, res) => {
  try {
    const sessionIds = agent.getAllSessions();
    res.json({
      success: true,
      data: {
        sessions: sessionIds,
        count: sessionIds.length
      }
    });
  } catch (error: any) {
    res.status(500).json({
      success: false,
      error: error.message || 'Internal server error'
    });
  }
});

/**
 * GET /api/sessions/:sessionId - 获取单个会话详情
 */
app.get('/api/sessions/:sessionId', (req, res) => {
  try {
    const { sessionId } = req.params;
    const history = agent.getSessionHistory(sessionId);
    
    res.json({
      success: true,
      data: {
        sessionId,
        messageCount: history.length,
        history
      }
    });
  } catch (error: any) {
    if (error.message.includes('not found')) {
      return res.status(404).json({
        success: false,
        error: `Session ${req.params.sessionId} not found`
      });
    }
    res.status(500).json({
      success: false,
      error: error.message || 'Internal server error'
    });
  }
});

/**
 * DELETE /api/sessions/:sessionId - 删除会话
 */
app.delete('/api/sessions/:sessionId', (req, res) => {
  try {
    const { sessionId } = req.params;
    agent.deleteSession(sessionId);
    
    res.json({
      success: true,
      message: `Session ${sessionId} deleted successfully`
    });
  } catch (error: any) {
    if (error.message.includes('not found')) {
      return res.status(404).json({
        success: false,
        error: `Session ${req.params.sessionId} not found`
      });
    }
    res.status(500).json({
      success: false,
      error: error.message || 'Internal server error'
    });
  }
});

/**
 * GET /api/skills - 获取所有技能
 */
app.get('/api/skills', (req, res) => {
  try {
    const skills = agent.getAllSkills();
    
    res.json({
      success: true,
      data: {
        skills,
        count: skills.length
      }
    });
  } catch (error: any) {
    res.status(500).json({
      success: false,
      error: error.message || 'Internal server error'
    });
  }
});

/**
 * GET /api/tools - 获取所有工具
 */
app.get('/api/tools', (req, res) => {
  try {
    const tools = agent.getAllTools();
    
    res.json({
      success: true,
      data: {
        tools,
        count: tools.length
      }
    });
  } catch (error: any) {
    res.status(500).json({
      success: false,
      error: error.message || 'Internal server error'
    });
  }
});

/**
 * GET /health - 健康检查
 */
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    version: '1.0.0',
    service: 'agent-runtime-integration-example'
  });
});

// ==================== Error Handling ====================

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: `Route ${req.method} ${req.url} not found`
  });
});

// Error handler
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('Unhandled error:', err);
  res.status(500).json({
    success: false,
    error: err.message || 'Internal server error'
  });
});

// ==================== Start Server ====================

async function startServer() {
  try {
    await initializeAgent();
    
    app.listen(PORT, '127.0.0.1', () => {
      console.log(`🚀 Agent Runtime Integration Example listening on port ${PORT}`);
      console.log(`📝 API Documentation:`);
      console.log(`   POST   http://localhost:${PORT}/api/chat`);
      console.log(`   GET    http://localhost:${PORT}/api/sessions`);
      console.log(`   GET    http://localhost:${PORT}/api/sessions/:sessionId`);
      console.log(`   DELETE http://localhost:${PORT}/api/sessions/:sessionId`);
      console.log(`   GET    http://localhost:${PORT}/api/skills`);
      console.log(`   GET    http://localhost:${PORT}/api/tools`);
      console.log(`   GET    http://localhost:${PORT}/health`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

startServer();

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('\nShutting down gracefully...');
  if (agent) {
    agent.destroy();
  }
  process.exit(0);
});

export { app, agent };
