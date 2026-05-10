import { useState, useRef } from 'react'
import {
  Input,
  Button,
  Card,
  Tag,
  Typography,
  Spin,
  Steps,
  Alert,
  Divider,
  Space,
  Tooltip,
  Descriptions,
  List,
  Flex,
} from 'antd'
import {
  SendOutlined,
  LoadingOutlined,
  GlobalOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  BulbOutlined,
  TeamOutlined,
  CodeOutlined,
  LayoutOutlined,
  SearchOutlined,
  StarOutlined,
  WarningOutlined,
  FileTextOutlined,
  GithubOutlined,
} from '@ant-design/icons'
import './App.css'

const { Title, Text, Paragraph } = Typography
const { TextArea } = Input

const API_BASE = import.meta.env.VITE_API_BASE_URL || ''

interface AnalysisResult {
  function: string
  targetUsers: string
  techStack: { name: string; confidence: string }[]
  contentStructure: string
  seo: string
  pros: string[]
  cons: string[]
  summary: string
}

type Status = 'idle' | 'fetching' | 'analyzing' | 'done' | 'error'

export default function App() {
  const [url, setUrl] = useState('')
  const [status, setStatus] = useState<Status>('idle')
  const [statusMsg, setStatusMsg] = useState('')
  const [result, setResult] = useState<AnalysisResult | null>(null)
  const [streamingText, setStreamingText] = useState('')
  const [errorMsg, setErrorMsg] = useState('')
  const abortRef = useRef<AbortController | null>(null)
  const fullTextRef = useRef('')

  const currentStep = status === 'idle' ? 0
    : status === 'fetching' ? 1
    : status === 'analyzing' ? 2
    : status === 'done' ? 3
    : 0

  const parseResult = (text: string) => {
    try {
      const jsonMatch = text.match(/\{[\s\S]*\}/)
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0])
        if (parsed.function && parsed.summary) {
          setResult(parsed)
        }
      }
    } catch {
      // JSON not yet parseable
    }
  }

  const handleAnalyze = async () => {
    if (!url.trim()) return

    setStatus('fetching')
    setStatusMsg('正在抓取网站内容...')
    setResult(null)
    setStreamingText('')
    setErrorMsg('')
    fullTextRef.current = ''

    const controller = new AbortController()
    abortRef.current = controller

    try {
      const resp = await fetch(`${API_BASE}/api/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: url.trim() }),
        signal: controller.signal,
      })

      if (!resp.ok) {
        const err = await resp.json()
        throw new Error(err.detail || '请求失败')
      }

      const reader = resp.body?.getReader()
      if (!reader) throw new Error('无法读取响应流')

      const decoder = new TextDecoder()
      let buffer = ''
      let inResult = false

      while (true) {
        const { done, value } = await reader.read()
        if (done) break

        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() || ''

        for (const line of lines) {
          if (!line.startsWith('data: ')) continue
          const data = line.slice(6).trim()
          if (!data) continue

          try {
            const parsed = JSON.parse(data)
            switch (parsed.type) {
              case 'status':
                setStatusMsg(parsed.content)
                if (parsed.content.includes('调用 AI')) {
                  setStatus('analyzing')
                }
                break
              case 'result_start':
                inResult = true
                setStatus('analyzing')
                break
              case 'chunk':
                if (inResult) {
                  fullTextRef.current += parsed.content
                  setStreamingText(fullTextRef.current)
                }
                break
              case 'result_end':
                inResult = false
                break
              case 'done':
                setStatus('done')
                setStatusMsg('分析完成')
                break
              case 'error':
                setStatus('error')
                setErrorMsg(parsed.content)
                break
            }
          } catch {
            // skip unparseable lines
          }
        }
      }

      // After stream ends, parse the accumulated text via ref (not stale state)
      if (fullTextRef.current) {
        parseResult(fullTextRef.current)
      }

    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') return
      setStatus('error')
      setErrorMsg(err instanceof Error ? err.message : '未知错误')
    }
  }

  const handleStop = () => {
    abortRef.current?.abort()
    setStatus('idle')
    setStatusMsg('')
    if (fullTextRef.current) {
      parseResult(fullTextRef.current)
    }
  }

  const confidenceColor = (c: string) => {
    switch (c) {
      case '高': return 'green'
      case '中': return 'orange'
      default: return 'default'
    }
  }

  const renderResult = () => {
    if (!result && status === 'done' && streamingText) {
      return (
        <Card className="result-card">
          <pre className="raw-output">{streamingText}</pre>
        </Card>
      )
    }

    if (!result) return null

    return (
      <div className="result-container">
        <Card
          className="result-card"
          title={
            <Space>
              <FileTextOutlined />
              <span>功能定位</span>
            </Space>
          }
        >
          <Paragraph className="result-text">{result.function}</Paragraph>
        </Card>

        <Card
          className="result-card"
          title={
            <Space>
              <TeamOutlined />
              <span>目标用户</span>
            </Space>
          }
        >
          <Paragraph className="result-text">{result.targetUsers}</Paragraph>
        </Card>

        <Card
          className="result-card"
          title={
            <Space>
              <CodeOutlined />
              <span>技术栈推测</span>
            </Space>
          }
        >
          <Flex wrap="wrap" gap="small">
            {result.techStack.map((t, i) => (
              <Tag key={i} color={confidenceColor(t.confidence)}>
                {t.name} ({t.confidence})
              </Tag>
            ))}
          </Flex>
        </Card>

        <Card
          className="result-card"
          title={
            <Space>
              <LayoutOutlined />
              <span>内容结构</span>
            </Space>
          }
        >
          <Paragraph className="result-text">{result.contentStructure}</Paragraph>
        </Card>

        <Card
          className="result-card"
          title={
            <Space>
              <SearchOutlined />
              <span>SEO 评估</span>
            </Space>
          }
        >
          <Paragraph className="result-text">{result.seo}</Paragraph>
        </Card>

        <Card
          className="result-card"
          title={
            <Space>
              <StarOutlined />
              <span>优点</span>
            </Space>
          }
        >
          <List
            dataSource={result.pros}
            renderItem={(item, i) => (
              <List.Item>
                <Space>
                  <CheckCircleOutlined style={{ color: '#52c41a' }} />
                  <span>{item}</span>
                </Space>
              </List.Item>
            )}
          />
        </Card>

        <Card
          className="result-card"
          title={
            <Space>
              <WarningOutlined />
              <span>待改进</span>
            </Space>
          }
        >
          <List
            dataSource={result.cons}
            renderItem={(item, i) => (
              <List.Item>
                <Space>
                  <CloseCircleOutlined style={{ color: '#ff4d4f' }} />
                  <span>{item}</span>
                </Space>
              </List.Item>
            )}
          />
        </Card>

        <Divider />

        <Card className="result-card summary-card">
          <Title level={4}>
            <BulbOutlined /> 总结
          </Title>
          <Paragraph className="result-text">{result.summary}</Paragraph>
        </Card>
      </div>
    )
  }

  return (
    <div className="app-container">
      <div className="app-header">
        <Title level={2} className="app-title">
          <GlobalOutlined /> 网站解读器
        </Title>
        <Text type="secondary" className="app-subtitle">
          输入网站 URL，AI 自动分析功能定位、技术栈、SEO 等
        </Text>
      </div>

      <Card className="input-card">
        <Space.Compact style={{ width: '100%' }} size="large">
          <Input
            size="large"
            placeholder="输入网站 URL，例如 https://example.com"
            prefix={<GlobalOutlined />}
            value={url}
            onChange={e => setUrl(e.target.value)}
            onPressEnter={handleAnalyze}
            disabled={status === 'fetching' || status === 'analyzing'}
          />
          <Tooltip title="开始分析">
            <Button
              type="primary"
              size="large"
              icon={<SendOutlined />}
              onClick={handleAnalyze}
              loading={status === 'fetching' || status === 'analyzing'}
              disabled={!url.trim()}
            >
              分析
            </Button>
          </Tooltip>
        </Space.Compact>
      </Card>

      {(status !== 'idle' || errorMsg) && (
        <Card className="progress-card">
          <Steps
            current={currentStep}
            size="small"
            items={[
              { title: '输入 URL', icon: <GlobalOutlined /> },
              { title: '抓取内容', icon: <LoadingOutlined /> },
              { title: 'AI 分析', icon: <BulbOutlined /> },
              { title: '完成', icon: <CheckCircleOutlined /> },
            ]}
          />

          {(status === 'fetching' || status === 'analyzing') && (
            <div className="status-bar">
              <Spin indicator={<LoadingOutlined style={{ fontSize: 18 }} spin />} />
              <Text className="status-text">{statusMsg}</Text>
              <Button size="small" danger onClick={handleStop}>
                停止
              </Button>
            </div>
          )}

          {status === 'analyzing' && streamingText && (
            <div className="streaming-box">
              <pre className="streaming-content">{streamingText}</pre>
            </div>
          )}

          {status === 'error' && (
            <Alert
              message="分析出错"
              description={errorMsg}
              type="error"
              showIcon
              closable
              onClose={() => setStatus('idle')}
            />
          )}
        </Card>
      )}

      {renderResult()}

      <div className="app-footer">
        <Text type="secondary">
          基于 DeepSeek AI 分析 · 结果仅供参考
        </Text>
      </div>
    </div>
  )
}
