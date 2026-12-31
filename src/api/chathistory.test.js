import { describe, expect, it, vi, beforeEach } from 'vitest'
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(), Channel: class {} }))
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn() }))
vi.mock('../components/typeline.js', () => ({ typeLine: vi.fn() }))
import { invoke } from '@tauri-apps/api/core'
import { chatHistory, chatIsKept } from './castle.js'
import { devRoom } from '../views/dev/devtabs.js'

describe("a Chat's history when it is drawn", () => {
  beforeEach(() => vi.clearAllMocks())

  it("rewinds a DEV tab's record, so a Chat drawn again (a room moved window) reads it from the start", async () => {
    invoke.mockResolvedValue(undefined)
    await expect(chatHistory(devRoom(2))).resolves.toEqual({ entries: [], earlier: false })
    expect(invoke).toHaveBeenCalledWith('dev_chat_rewind', { slot: 2 })
    expect(invoke).not.toHaveBeenCalledWith('chat_history', expect.anything())
  })

  it('asks the core for the newest page of every other room, and for more pages when it is told', async () => {
    invoke.mockResolvedValue({ entries: [{ id: 'a' }], earlier: true })
    await expect(chatHistory('main')).resolves.toEqual({ entries: [{ id: 'a' }], earlier: true })
    expect(invoke).toHaveBeenCalledWith('chat_history', { room: 'main', pages: 1 })
    await chatHistory(undefined, 3)
    expect(invoke).toHaveBeenLastCalledWith('chat_history', { room: undefined, pages: 3 })
    expect(invoke).not.toHaveBeenCalledWith('dev_chat_rewind', expect.anything())
  })

  it('knows whose talk is kept', () => {
    expect([undefined, 'story', devRoom(2)].map(chatIsKept)).toEqual([true, true, false])
  })
})
