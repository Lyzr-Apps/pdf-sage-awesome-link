'use client'

import { useState, useEffect, useRef } from 'react'
import { callAIAgent } from '@/lib/aiAgent'
import { copyToClipboard } from '@/lib/clipboard'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Search,
  Loader2,
  Moon,
  Sun,
  Settings,
  ChevronDown,
  ChevronRight,
  Copy,
  Check,
  ThumbsUp,
  ThumbsDown,
  Plus,
  FileText,
  Menu,
  X
} from 'lucide-react'

// TypeScript Interfaces based on actual agent response
interface Source {
  document_name: string
  page: number
  excerpt: string
  relevance_score: number
}

interface KnowledgeSearchResult {
  answer: string
  sources: Source[]
  citations: Record<string, any>
}

interface KnowledgeSearchMetadata {
  agent_name: string
  timestamp: string
  sources_count: number
  query_context: string
}

interface KnowledgeSearchResponse {
  status: 'success' | 'error'
  result: KnowledgeSearchResult
  metadata: KnowledgeSearchMetadata
}

interface Message {
  id: string
  type: 'user' | 'assistant'
  content: string
  timestamp: Date
  response?: KnowledgeSearchResponse
}

interface Conversation {
  id: string
  title: string
  timestamp: Date
  messages: Message[]
}

const AGENT_ID = '69827e008b7b2f8d7d36411e'
const RAG_ID = '69827de97311df9b1f064392'

export default function Home() {
  const [isDark, setIsDark] = useState(true)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [currentConversation, setCurrentConversation] = useState<Conversation | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [followUpQuery, setFollowUpQuery] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [expandedSources, setExpandedSources] = useState<Set<number>>(new Set())
  const [highlightedCitation, setHighlightedCitation] = useState<number | null>(null)
  const [copiedAnswer, setCopiedAnswer] = useState(false)
  const [feedback, setFeedback] = useState<Record<string, 'up' | 'down' | null>>({})

  const messagesEndRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)

  // Load conversations from localStorage
  useEffect(() => {
    const saved = localStorage.getItem('knowledge-search-conversations')
    if (saved) {
      const parsed = JSON.parse(saved)
      const restored = parsed.map((conv: any) => ({
        ...conv,
        timestamp: new Date(conv.timestamp),
        messages: conv.messages.map((msg: any) => ({
          ...msg,
          timestamp: new Date(msg.timestamp)
        }))
      }))
      setConversations(restored)
    }
  }, [])

  // Save conversations to localStorage
  useEffect(() => {
    if (conversations.length > 0) {
      localStorage.setItem('knowledge-search-conversations', JSON.stringify(conversations))
    }
  }, [conversations])

  // Scroll to bottom when messages change
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [currentConversation?.messages])

  const handleSearch = async (query: string) => {
    if (!query.trim()) return

    const messageId = Date.now().toString()
    const userMessage: Message = {
      id: messageId,
      type: 'user',
      content: query,
      timestamp: new Date()
    }

    // Create or update conversation
    let conversation = currentConversation
    if (!conversation) {
      conversation = {
        id: Date.now().toString(),
        title: query.slice(0, 50) + (query.length > 50 ? '...' : ''),
        timestamp: new Date(),
        messages: []
      }
      setCurrentConversation(conversation)
    }

    // Add user message
    const updatedMessages = [...conversation.messages, userMessage]
    const updatedConversation = { ...conversation, messages: updatedMessages }
    setCurrentConversation(updatedConversation)

    setIsLoading(true)
    setSearchQuery('')
    setFollowUpQuery('')

    try {
      const result = await callAIAgent(query, AGENT_ID)

      const assistantMessage: Message = {
        id: (Date.now() + 1).toString(),
        type: 'assistant',
        content: result.success && result.response.result?.answer
          ? result.response.result.answer
          : 'I apologize, but I encountered an error processing your request.',
        timestamp: new Date(),
        response: result.success ? (result.response as KnowledgeSearchResponse) : undefined
      }

      const finalMessages = [...updatedMessages, assistantMessage]
      const finalConversation = { ...updatedConversation, messages: finalMessages }

      setCurrentConversation(finalConversation)

      // Update conversations list
      setConversations(prev => {
        const existing = prev.findIndex(c => c.id === finalConversation.id)
        if (existing >= 0) {
          const updated = [...prev]
          updated[existing] = finalConversation
          return updated
        }
        return [finalConversation, ...prev]
      })
    } catch (error) {
      console.error('Search error:', error)
    } finally {
      setIsLoading(false)
    }
  }

  const handleNewSearch = () => {
    setCurrentConversation(null)
    setSearchQuery('')
    setFollowUpQuery('')
    setExpandedSources(new Set())
    setHighlightedCitation(null)
  }

  const handleCopyAnswer = async (answer: string) => {
    const success = await copyToClipboard(answer)
    if (success) {
      setCopiedAnswer(true)
      setTimeout(() => setCopiedAnswer(false), 2000)
    }
  }

  const handleFeedback = (messageId: string, type: 'up' | 'down') => {
    setFeedback(prev => ({
      ...prev,
      [messageId]: prev[messageId] === type ? null : type
    }))
  }

  const toggleSourceExpansion = (index: number) => {
    setExpandedSources(prev => {
      const next = new Set(prev)
      if (next.has(index)) {
        next.delete(index)
      } else {
        next.add(index)
      }
      return next
    })
  }

  const highlightCitation = (index: number) => {
    setHighlightedCitation(index)
    setExpandedSources(prev => new Set([...prev, index]))
    setTimeout(() => setHighlightedCitation(null), 2000)
  }

  const renderAnswerWithCitations = (answer: string) => {
    // Parse citations like [1], [2], etc.
    const parts = answer.split(/(\[\d+\])/g)

    return parts.map((part, idx) => {
      const citationMatch = part.match(/\[(\d+)\]/)
      if (citationMatch) {
        const citationNum = parseInt(citationMatch[1]) - 1
        return (
          <button
            key={idx}
            onClick={() => highlightCitation(citationNum)}
            className="inline-flex items-center justify-center w-5 h-5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 bg-blue-50 dark:bg-blue-950 rounded-full mx-0.5 cursor-pointer transition-colors"
          >
            {citationMatch[1]}
          </button>
        )
      }
      return <span key={idx}>{part}</span>
    })
  }

  const bgClass = isDark ? 'bg-[#1a1a2e]' : 'bg-gray-50'
  const cardBgClass = isDark ? 'bg-gray-900 border-gray-800' : 'bg-white border-gray-200'
  const textClass = isDark ? 'text-white' : 'text-gray-900'
  const subtextClass = isDark ? 'text-gray-400' : 'text-gray-600'

  return (
    <div className={`min-h-screen ${bgClass} ${textClass} transition-colors duration-200`}>
      {/* Header */}
      <header className={`sticky top-0 z-50 ${cardBgClass} border-b backdrop-blur-sm bg-opacity-90`}>
        <div className="flex items-center justify-between px-4 py-3">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="lg:hidden"
            >
              {sidebarOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </Button>
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-600 to-purple-600 flex items-center justify-center">
                <Search className="h-4 w-4 text-white" />
              </div>
              <h1 className="text-lg font-semibold">Knowledge Search</h1>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setIsDark(!isDark)}
            >
              {isDark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
            </Button>
            <Button variant="ghost" size="icon">
              <Settings className="h-5 w-5" />
            </Button>
          </div>
        </div>
      </header>

      <div className="flex">
        {/* Sidebar */}
        <aside
          className={`${
            sidebarOpen ? 'translate-x-0' : '-translate-x-full'
          } fixed lg:sticky lg:translate-x-0 top-[57px] left-0 h-[calc(100vh-57px)] w-72 ${cardBgClass} border-r transition-transform duration-200 z-40`}
        >
          <div className="flex flex-col h-full">
            <div className="p-4">
              <Button
                onClick={handleNewSearch}
                className="w-full bg-blue-600 hover:bg-blue-700 text-white"
              >
                <Plus className="h-4 w-4 mr-2" />
                New Search
              </Button>
            </div>

            <Separator />

            <ScrollArea className="flex-1 px-4">
              <div className="space-y-2 py-4">
                {conversations.length === 0 ? (
                  <p className={`text-sm ${subtextClass} text-center py-8`}>
                    No search history yet
                  </p>
                ) : (
                  conversations.map((conv) => (
                    <button
                      key={conv.id}
                      onClick={() => setCurrentConversation(conv)}
                      className={`w-full text-left px-3 py-2 rounded-lg transition-colors ${
                        currentConversation?.id === conv.id
                          ? 'bg-blue-600 text-white'
                          : isDark
                          ? 'hover:bg-gray-800'
                          : 'hover:bg-gray-100'
                      }`}
                    >
                      <p className="text-sm font-medium truncate">{conv.title}</p>
                      <p className={`text-xs ${
                        currentConversation?.id === conv.id ? 'text-blue-100' : subtextClass
                      }`}>
                        {conv.timestamp.toLocaleDateString()}
                      </p>
                    </button>
                  ))
                )}
              </div>
            </ScrollArea>
          </div>
        </aside>

        {/* Main Content */}
        <main className="flex-1 min-h-[calc(100vh-57px)]">
          {!currentConversation || currentConversation.messages.length === 0 ? (
            // Initial Search Screen
            <div className="flex flex-col items-center justify-center min-h-[calc(100vh-57px)] px-4">
              <div className="w-full max-w-2xl space-y-6">
                <div className="text-center space-y-3">
                  <div className="w-16 h-16 mx-auto rounded-full bg-gradient-to-br from-blue-600 to-purple-600 flex items-center justify-center">
                    <Search className="h-8 w-8 text-white" />
                  </div>
                  <h2 className="text-3xl font-bold">
                    Search Your Knowledge Base
                  </h2>
                  <p className={subtextClass}>
                    Ask anything about your documents and get instant, cited answers
                  </p>
                </div>

                <Card className={cardBgClass}>
                  <CardContent className="p-6">
                    <div className="flex gap-2">
                      <Input
                        ref={searchInputRef}
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                            handleSearch(searchQuery)
                          }
                        }}
                        placeholder="Ask anything about your documents..."
                        className="h-12 text-base"
                      />
                      <Button
                        onClick={() => handleSearch(searchQuery)}
                        disabled={!searchQuery.trim() || isLoading}
                        className="h-12 px-6 bg-blue-600 hover:bg-blue-700"
                      >
                        {isLoading ? (
                          <Loader2 className="h-5 w-5 animate-spin" />
                        ) : (
                          <Search className="h-5 w-5" />
                        )}
                      </Button>
                    </div>
                    <div className="mt-3 flex items-center justify-between">
                      <p className={`text-xs ${subtextClass}`}>
                        Press <kbd className="px-2 py-1 bg-gray-200 dark:bg-gray-800 rounded text-xs">⌘</kbd> +
                        <kbd className="px-2 py-1 bg-gray-200 dark:bg-gray-800 rounded text-xs ml-1">Enter</kbd> to search
                      </p>
                    </div>
                  </CardContent>
                </Card>

                {/* Suggested Queries */}
                <div className="space-y-3">
                  <p className={`text-sm font-medium ${subtextClass}`}>Suggested queries:</p>
                  <div className="flex flex-wrap gap-2">
                    {[
                      'What are the key findings?',
                      'Summarize the main points',
                      'What are the recommendations?',
                      'List the important dates'
                    ].map((query) => (
                      <Button
                        key={query}
                        variant="outline"
                        size="sm"
                        onClick={() => handleSearch(query)}
                        className="text-sm"
                      >
                        {query}
                      </Button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            // Conversation View
            <div className="flex flex-col h-[calc(100vh-57px)]">
              <ScrollArea className="flex-1 px-4 py-6">
                <div className="max-w-4xl mx-auto space-y-6">
                  {currentConversation.messages.map((message) => (
                    <div key={message.id}>
                      {message.type === 'user' ? (
                        // User Message
                        <div className="flex justify-end">
                          <div className={`max-w-[80%] px-4 py-3 rounded-2xl ${
                            isDark ? 'bg-blue-900 bg-opacity-30' : 'bg-blue-50'
                          }`}>
                            <p className="text-sm">{message.content}</p>
                          </div>
                        </div>
                      ) : (
                        // Assistant Response
                        <div className="space-y-4">
                          <Card className={cardBgClass}>
                            <CardContent className="p-6 space-y-4">
                              {/* Answer */}
                              <div className="prose prose-sm dark:prose-invert max-w-none">
                                <p className="text-base leading-relaxed">
                                  {message.response?.result?.answer
                                    ? renderAnswerWithCitations(message.response.result.answer)
                                    : message.content}
                                </p>
                              </div>

                              {/* Sources Section */}
                              {message.response?.result?.sources && message.response.result.sources.length > 0 && (
                                <Collapsible>
                                  <div className="space-y-3">
                                    <Separator />
                                    <CollapsibleTrigger asChild>
                                      <Button variant="ghost" className="w-full justify-between p-0 h-auto">
                                        <div className="flex items-center gap-2">
                                          <FileText className="h-4 w-4" />
                                          <span className="font-medium">
                                            Sources ({message.response.result.sources.length})
                                          </span>
                                        </div>
                                        <ChevronDown className="h-4 w-4" />
                                      </Button>
                                    </CollapsibleTrigger>
                                    <CollapsibleContent className="space-y-2 pt-2">
                                      {message.response.result.sources.map((source, idx) => (
                                        <Card
                                          key={idx}
                                          className={`transition-all duration-200 ${
                                            highlightedCitation === idx
                                              ? 'ring-2 ring-blue-500'
                                              : isDark
                                              ? 'bg-gray-800 border-gray-700'
                                              : 'bg-gray-50 border-gray-200'
                                          }`}
                                        >
                                          <CardHeader className="p-4 pb-2">
                                            <div className="flex items-start justify-between">
                                              <div className="flex items-start gap-2 flex-1">
                                                <Badge variant="secondary" className="mt-0.5">
                                                  {idx + 1}
                                                </Badge>
                                                <div className="flex-1 min-w-0">
                                                  <CardTitle className="text-sm font-medium truncate">
                                                    {source.document_name}
                                                  </CardTitle>
                                                  <div className="flex items-center gap-3 mt-1">
                                                    <p className={`text-xs ${subtextClass}`}>
                                                      Page {source.page}
                                                    </p>
                                                    {source.relevance_score !== undefined && (
                                                      <Badge variant="outline" className="text-xs">
                                                        {(source.relevance_score * 100).toFixed(0)}% match
                                                      </Badge>
                                                    )}
                                                  </div>
                                                </div>
                                              </div>
                                              <Button
                                                variant="ghost"
                                                size="sm"
                                                onClick={() => toggleSourceExpansion(idx)}
                                              >
                                                {expandedSources.has(idx) ? (
                                                  <ChevronDown className="h-4 w-4" />
                                                ) : (
                                                  <ChevronRight className="h-4 w-4" />
                                                )}
                                              </Button>
                                            </div>
                                          </CardHeader>
                                          {expandedSources.has(idx) && (
                                            <CardContent className="p-4 pt-0">
                                              <div className={`text-sm ${subtextClass} p-3 rounded ${
                                                isDark ? 'bg-gray-900' : 'bg-white'
                                              }`}>
                                                {source.excerpt}
                                              </div>
                                            </CardContent>
                                          )}
                                        </Card>
                                      ))}
                                    </CollapsibleContent>
                                  </div>
                                </Collapsible>
                              )}

                              {/* Action Buttons */}
                              <div className="flex items-center gap-2 pt-2">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleCopyAnswer(message.content)}
                                >
                                  {copiedAnswer ? (
                                    <>
                                      <Check className="h-4 w-4 mr-2" />
                                      Copied
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="h-4 w-4 mr-2" />
                                      Copy
                                    </>
                                  )}
                                </Button>
                                <Separator orientation="vertical" className="h-6" />
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleFeedback(message.id, 'up')}
                                  className={feedback[message.id] === 'up' ? 'text-green-600' : ''}
                                >
                                  <ThumbsUp className="h-4 w-4" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleFeedback(message.id, 'down')}
                                  className={feedback[message.id] === 'down' ? 'text-red-600' : ''}
                                >
                                  <ThumbsDown className="h-4 w-4" />
                                </Button>
                              </div>
                            </CardContent>
                          </Card>
                        </div>
                      )}
                    </div>
                  ))}

                  {/* Loading State */}
                  {isLoading && (
                    <Card className={cardBgClass}>
                      <CardContent className="p-6 space-y-3">
                        <div className="flex items-center gap-2">
                          <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
                          <p className="text-sm text-blue-600">Searching knowledge base...</p>
                        </div>
                        <Skeleton className="h-4 w-full" />
                        <Skeleton className="h-4 w-5/6" />
                        <Skeleton className="h-4 w-4/6" />
                      </CardContent>
                    </Card>
                  )}

                  <div ref={messagesEndRef} />
                </div>
              </ScrollArea>

              {/* Follow-up Input */}
              <div className={`border-t ${isDark ? 'border-gray-800' : 'border-gray-200'} p-4`}>
                <div className="max-w-4xl mx-auto">
                  <div className="flex gap-2">
                    <Textarea
                      value={followUpQuery}
                      onChange={(e) => setFollowUpQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                          e.preventDefault()
                          handleSearch(followUpQuery)
                        }
                      }}
                      placeholder="Ask a follow-up question..."
                      className="min-h-[48px] max-h-32 resize-none"
                      rows={1}
                    />
                    <Button
                      onClick={() => handleSearch(followUpQuery)}
                      disabled={!followUpQuery.trim() || isLoading}
                      className="h-12 px-6 bg-blue-600 hover:bg-blue-700"
                    >
                      {isLoading ? (
                        <Loader2 className="h-5 w-5 animate-spin" />
                      ) : (
                        <Search className="h-5 w-5" />
                      )}
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  )
}
