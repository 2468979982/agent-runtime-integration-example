# Agent Runtime 集成示例

这是一个示例应用，演示如何将 Agent Runtime 集成到新的 Express 应用中。

---

## 📋 目录

- [项目介绍](#项目介绍)
- [快速开始](#快速开始)
- [工作原理](#工作原理)
- [API 端点文档](#api-端点文档)
- [项目结构](#项目结构)
- [配置说明](#配置说明)
- [示例代码](#示例代码)
- [故障排除](#故障排除)
- [开发指南](#开发指南)
- [许可证](#许可证)
- [贡献](#贡献)

---

## 📖 项目介绍

本示例展示了如何将 **Agent Runtime** 作为模块集成到现有应用中，而不是作为独立服务运行。

### 适用场景

✅ **适合使用本方案，如果你的应用：**
- 需要深度集成 Agent 功能
- 希望在同一进程内调用 Agent
- 需要直接访问 Agent Runtime 的内部状态
- 希望减少网络开销

❌ **不适合使用本方案，如果你的应用：**
- 需要独立扩展 Agent 功能
- 需要使用多种编程语言调用 Agent
- 需要多个应用共享同一个 Agent 实例

（对于后一种情况，请参考[方案 A：Docker 部署](../agent-runtime/README-DEPLOYMENT.md)）

### 特性

- ✅ 直接将 Agent Runtime 作为 npm 包导入
- ✅ 完整的 TypeScript 类型支持
- ✅ 在同一进程内运行，性能更高
- ✅ 可以通过 API 管理会话和技能
- ✅ 支持热重载配置

---

## 🚀 快速开始

### 前置要求

- Node.js 20+
- npm 10+
- Agent Runtime 项目（在 `../agent-runtime` 目录）

### 步骤 1：安装依赖

```bash
cd agent-runtime-integration-example
npm install
```

### 步骤 2：配置环境变量

创建 `.env` 文件：

```bash
# .env
OPENAI_API_KEY=your_openai_api_key_here
OPENAI_BASE_URL=https://api.openai.com/v1
OPENAI_MODEL=gpt-4
PORT=3000
```

### 步骤 3：构建并运行

**开发模式（使用 ts-node，支持热重载）：**

```bash
npm run dev
```

**生产模式（先编译，再运行）：**

```bash
npm run build
npm start
```

服务器将在 `http://localhost:3000` 启动。

### 步骤 4：验证部署

```bash
# 健康检查
curl http://localhost:3000/health

# 预期响应
# {"status":"ok","timestamp":"2026-06-30T03:55:00.000Z","uptime":10.5,"version":"1.0.0","service":"agent-runtime-integration-example"}
```

---

## 🔧 工作原理

### 架构图

```mermaid
graph TD
    Client[客户端] -->|HTTP Request| Express[Express App]
    Express --> AR[Agent Runtime Core]
    AR --> LLM[LLM Connector]
    AR --> TM[Tool Manager]
    AR --> SM[Session Manager]
    LLM --> ExtAPI[External LLM API]
    TM --> Tools[Builtin Tools + MCP Tools]
    SM --> Memory[In-Memory Session Store]
    
    style Client fill:#e1f5ff
    style Express fill:#fff4e1
    style AR fill:#e8f5e9
    style LLM fill:#fce4ec
    style ExtAPI fill:#f3e5f5
```

### 集成流程

1. **导入 Agent Runtime**
   ```typescript
   import { AgentRuntime } from '../agent-runtime';
   ```

2. **初始化 Agent**
   ```typescript
   const agent = new AgentRuntime();
   await agent.initialize(
     'config/agent-config.json',
     'config/tools-config.json',
     'config/prompt-config.json'
   );
   ```

3. **在 Express 路由中使用**
   ```typescript
   app.post('/api/chat', async (req, res) => {
     const { sessionId, message } = req.body;
     const response = await agent.chat(sessionId, message);
     res.json({ success: true, data: { content: response } });
   });
   ```

4. **清理资源（应用关闭时）**
   ```typescript
   process.on('SIGINT', () => {
     agent.destroy();
     process.exit(0);
   });
   ```

### 关键设计决策

#### 为什么直接导入而不是使用 HTTP？

**优点：**
- 更低的延迟（无网络开销）
- 直接访问内部状态（会话、配置）
- 更简单（无需序列化/反序列化）

**缺点：**
- 耦合度高（Agent Runtime 和主应用在同一进程）
- 难以独立扩展
- 一个崩溃会影响另一个

#### 如何解耦？

如果未来需要解耦，可以：
1. 将 Agent Runtime 改为独立服务（参考方案 A）
2. 通过 HTTP 调用（参考 `src/index.ts` 中的 API 路由）
3. 使用消息队列（如 RabbitMQ）异步通信

---

## 📡 API 端点文档

### 1. 聊天

**POST** `/api/chat`

请求体：
```json
{
  "sessionId": "user-session-123",
  "message": "你好，请帮我计算 123 + 456"
}
```

响应：
```json
{
  "success": true,
  "data": {
    "content": "结果是 579",
    "toolCalls": [...],
    "usage": {...}
  }
}
```

**Curl 示例：**

```bash
curl -X POST http://localhost:3000/api/chat \
  -H "Content-Type: application/json" \
  -d '{"sessionId": "test-session", "message": "你好"}'
```

---

### 2. 获取所有会话

**GET** `/api/sessions`

响应：
```json
{
  "success": true,
  "data": {
    "sessions": ["session-1", "session-2"],
    "count": 2
  }
}
```

**Curl 示例：**

```bash
curl http://localhost:3000/api/sessions
```

---

### 3. 获取单个会话详情

**GET** `/api/sessions/:sessionId`

响应：
```json
{
  "success": true,
  "data": {
    "sessionId": "user-session-123",
    "messageCount": 10,
    "history": [...]
  }
}
```

---

### 4. 删除会话

**DELETE** `/api/sessions/:sessionId`

响应：
```json
{
  "success": true,
  "message": "Session user-session-123 deleted successfully"
}
```

---

### 5. 获取所有技能

**GET** `/api/skills`

响应：
```json
{
  "success": true,
  "data": {
    "skills": [
      {
        "slug": "calculator",
        "name": "Calculator",
        "description": "执行数学计算",
        "status": "enabled",
        "hasReferences": false,
        "hasScripts": false
      }
    ],
    "count": 1
  }
}
```

---

### 6. 获取所有工具

**GET** `/api/tools`

响应：
```json
{
  "success": true,
  "data": {
    "tools": [...],
    "count": 8
  }
}
```

---

### 7. 健康检查

**GET** `/health`

响应：
```json
{
  "status": "ok",
  "timestamp": "2026-06-30T03:55:00.000Z",
  "uptime": 123.45,
  "version": "1.0.0",
  "service": "agent-runtime-integration-example"
}
```

## 📁 项目结构

```
agent-runtime-integration-example/
├── src/
│   ├── index.ts              # 应用入口，Express 服务器
│   ├── core/                # Agent Runtime 核心模块
│   ├── tools/               # 内置工具实现
│   ├── types/               # TypeScript 类型定义
│   └── utils/               # 工具函数
├── config/                  # 配置文件
│   ├── agent-config.json    # Agent 配置（LLM、技能）
│   ├── tools-config.json    # 工具配置
│   └── prompt-config.json   # Prompt 模板配置
├── agent-runtime.ts         # AgentRuntime 主类
├── package.json
├── tsconfig.json
└── README-INTEGRATION.md   # 本文档
```

## 🔧 配置说明

### agent-config.json

配置 LLM 连接和技能加载：

```json
{
  "llm": {
    "provider": "openai",
    "apiKey": "${ENV:OPENAI_API_KEY}",
    "baseURL": "${ENV:OPENAI_BASE_URL}",
    "model": "${ENV:OPENAI_MODEL}",
    "temperature": 0.7,
    "maxTokens": 2000
  },
  "skills": {
    "skillsFolder": "./skills",
    "autoLoadSkills": true,
    "builtinSkills": []
  }
}
```

### tools-config.json

配置可用工具：

```json
{
  "sandboxDir": "./data",
  "builtinTools": [
    "calculator",
    "get_current_time",
    "read_file",
    "write_file",
    "edit_file",
    "list_files",
    "create_directory",
    "delete_file"
  ],
  "mcpServers": []
}
```

## 💡 示例代码

### 使用 curl 测试 API

```bash
# 1. 发送聊天消息
curl -X POST http://localhost:3000/api/chat \
  -H "Content-Type: application/json" \
  -d '{
    "sessionId": "test-session",
    "message": "你好，请介绍一下自己"
  }'

# 2. 查看所有会话
curl http://localhost:3000/api/sessions

# 3. 查看特定会话
curl http://localhost:3000/api/sessions/test-session

# 4. 查看所有技能
curl http://localhost:3000/api/skills

# 5. 健康检查
curl http://localhost:3000/health
```

### 使用 JavaScript/TypeScript 调用 API

```typescript
import axios from 'axios';

const API_BASE = 'http://localhost:3000';

// 发送聊天消息
async function chat(sessionId: string, message: string) {
  const response = await axios.post(`${API_BASE}/api/chat`, {
    sessionId,
    message
  });
  
  return response.data.data;
}

// 使用示例
const result = await chat('user-123', '你好！');
console.log(result.content);
```

## 🐛 故障排除

### 问题 1: `Cannot find module './src/...'`

**原因**: Agent Runtime 源代码路径不正确。

**解决**: 确保 `agent-runtime.ts` 在根目录，且 `src/` 目录包含所有核心模块。

---

### 问题 2: `Failed to initialize Agent Runtime`

**原因**: 配置文件缺失或环境变量未设置。

**解决**:
1. 检查 `config/` 目录是否存在
2. 确保 `.env` 文件包含 `OPENAI_API_KEY`
3. 检查配置文件中的环境变量引用是否正确

---

### 问题 3: `Tool execution failed`

**原因**: 工具执行出错（如文件操作权限问题）。

**解决**:
1. 检查 `tools-config.json` 中的 `sandboxDir` 配置
2. 确保沙箱目录存在且有读写权限
3. 查看日志获取详细错误信息

---

### 问题 4: TypeScript 编译错误

**原因**: 类型定义缺失或版本不兼容。

**解决**:
```bash
# 重新安装依赖
rm -rf node_modules package-lock.json
npm install
```

---

## 📝 开发指南

### 添加新工具

1. 在 `src/tools/builtin/` 创建新工具类
2. 在 `agent-runtime.ts` 的 `registerBuiltinTools()` 中注册工具
3. 重启服务器

### 添加新技能

1. 在 `skills/` 目录创建技能文件夹
2. 添加 `SKILL.md` 文件（包含技能文档）
3. 技能将自动加载（如果启用了 `autoLoadSkills`）

### 自定义 LLM 提供商

修改 `agent-config.json` 中的 `llm` 配置，支持任何兼容 OpenAI API 的提供商。

## 📄 许可证

ISC

## 🤝 贡献

欢迎提交 Issue 和 Pull Request！

---

**作者**: Agent Runtime Team  
**创建时间**: 2026-06-30  
**版本**: 1.0.0
