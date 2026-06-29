# 测试脚本 - Agent Runtime 集成示例

这个脚本演示如何测试 API 端点。

## 启动服务器

```bash
cd agent-runtime-integration-example
npm run dev
```

服务器将在 `http://localhost:3000` 启动。

## 测试 API 端点

### 1. 健康检查

```bash
curl http://localhost:3000/health
```

预期响应：
```json
{
  "status": "ok",
  "timestamp": "2026-06-30T...",
  "uptime": ...,
  "version": "1.0.0",
  "service": "agent-runtime-integration-example"
}
```

---

### 2. 聊天

```bash
curl -X POST http://localhost:3000/api/chat \
  -H "Content-Type: application/json" \
  -d '{
    "sessionId": "test-session-001",
    "message": "你好，请介绍一下自己"
  }'
```

预期响应：
```json
{
  "success": true,
  "data": {
    "content": "你好！我是一个 AI Agent...",
    "toolCalls": [...],
    "usage": {...}
  }
}
```

---

### 3. 获取所有会话

```bash
curl http://localhost:3000/api/sessions
```

预期响应：
```json
{
  "success": true,
  "data": {
    "sessions": ["test-session-001"],
    "count": 1
  }
}
```

---

### 4. 获取单个会话详情

```bash
curl http://localhost:3000/api/sessions/test-session-001
```

预期响应：
```json
{
  "success": true,
  "data": {
    "sessionId": "test-session-001",
    "messageCount": 2,
    "history": [...]
  }
}
```

---

### 5. 获取所有技能

```bash
curl http://localhost:3000/api/skills
```

预期响应：
```json
{
  "success": true,
  "data": {
    "skills": [...],
    "count": ...
  }
}
```

---

### 6. 获取所有工具

```bash
curl http://localhost:3000/api/tools
```

预期响应：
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

### 7. 删除会话

```bash
curl -X DELETE http://localhost:3000/api/sessions/test-session-001
```

预期响应：
```json
{
  "success": true,
  "message": "Session test-session-001 deleted successfully"
}
```

---

## 使用 JavaScript/TypeScript 测试

```javascript
// test-api.js
const axios = require('axios');

const API_BASE = 'http://localhost:3000';

async function testAPI() {
  try {
    // 1. 健康检查
    console.log('1. Testing health check...');
    const health = await axios.get(`${API_BASE}/health`);
    console.log('✅ Health check:', health.data);

    // 2. 发送聊天消息
    console.log('\n2. Testing chat...');
    const chatResponse = await axios.post(`${API_BASE}/api/chat`, {
      sessionId: 'test-js-001',
      message: '你好！请问你能做什么？'
    });
    console.log('✅ Chat response:', chatResponse.data);

    // 3. 获取会话列表
    console.log('\n3. Testing get sessions...');
    const sessions = await axios.get(`${API_BASE}/api/sessions`);
    console.log('✅ Sessions:', sessions.data);

    // 4. 获取技能列表
    console.log('\n4. Testing get skills...');
    const skills = await axios.get(`${API_BASE}/api/skills`);
    console.log('✅ Skills:', skills.data);

    console.log('\n🎉 All tests passed!');
  } catch (error) {
    console.error('❌ Test failed:', error.response?.data || error.message);
  }
}

testAPI();
```

运行测试：
```bash
node test-api.js
```

---

## 使用 Postman/Insomnia

导入以下 API 集合：

### POST /api/chat
- URL: `http://localhost:3000/api/chat`
- Body (JSON):
  ```json
  {
    "sessionId": "{{$randomUUID}}",
    "message": "你好，请帮我计算 123 + 456"
  }
  ```

### GET /api/sessions
- URL: `http://localhost:3000/api/sessions`

### GET /api/skills
- URL: `http://localhost:3000/api/skills`

---

## 故障排除

### 问题 1: `Failed to initialize Agent Runtime`

**解决**:
1. 检查 `.env` 文件是否包含有效的 `OPENAI_API_KEY`
2. 检查 `config/` 目录下的配置文件是否存在
3. 查看日志文件 `logs/agent.log`

### 问题 2: `Port 3000 already in use`

**解决**:
```bash
# 更改端口
PORT=3001 npm run dev
```

或在 `.env` 文件中设置 `PORT=3001`。

### 问题 3: 聊天请求超时

**原因**: LLM API 调用失败。

**解决**:
1. 检查网络连接
2. 验证 API Key 是否有效
3. 检查 `config/agent-config.json` 中的 LLM 配置

---

## 下一步

1. **自定义工具**: 在 `src/tools/builtin/` 添加新工具
2. **自定义技能**: 在 `skills/` 目录添加技能文档
3. **部署**: 使用 `npm run build` 编译，然后 `npm start` 运行生产版本

---

**测试愉快！** 🚀
