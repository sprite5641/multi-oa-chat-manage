import { Test } from '@nestjs/testing'
import { ErasureProcessor } from './erasure.processor'
import { DRIZZLE } from '../../infra/database/database.module'
import { R2Service } from '../../infra/r2/r2.service'
import type { Job } from 'bullmq'

const TENANT_ID = 'tenant-aaa'
const CONTACT_ID = 'contact-bbb'
const JOB_RECORD_ID = 'pdpa-job-111'

const CONV_IDS = ['conv-1', 'conv-2']
const MSG_IDS = Array.from({ length: 10 }, (_, i) => `msg-${i + 1}`)
const ATT_R2_KEYS = ['att/1.jpg', 'att/2.jpg', 'att/3.jpg']

function makeJob(data: object): Job {
  return { data } as unknown as Job
}

describe('ErasureProcessor', () => {
  let processor: ErasureProcessor
  let mockDb: Record<string, jest.Mock>
  let mockR2: { deleteMany: jest.Mock }

  beforeEach(async () => {
    // Track calls through the fluent chain
    const deleteFn = jest.fn().mockReturnThis()
    const whereFn = jest.fn().mockReturnThis()
    const setFn = jest.fn().mockReturnThis()
    const updateFn = jest.fn().mockReturnThis()
    const insertFn = jest.fn().mockReturnThis()
    const valuesFn = jest.fn().mockReturnThis()

    // select chain returns different data depending on what's being selected
    let selectCallCount = 0
    const selectFn = jest.fn().mockImplementation(() => ({
      from: jest.fn().mockReturnThis(),
      where: jest.fn().mockImplementation(() => {
        selectCallCount++
        // 1st call: conversations, 2nd: messages, 3rd: attachments
        if (selectCallCount === 1) return Promise.resolve(CONV_IDS.map((id) => ({ id })))
        if (selectCallCount === 2) return Promise.resolve(MSG_IDS.map((id) => ({ id })))
        return Promise.resolve(ATT_R2_KEYS.map((r2Key) => ({ r2Key })))
      }),
    }))

    const txMock = {
      delete: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      insert: jest.fn().mockReturnThis(),
      values: jest.fn().mockResolvedValue(undefined),
    }
    // chain delete().where() on tx
    txMock.delete.mockReturnValue({ where: txMock.where })
    txMock.where.mockReturnValue({ where: txMock.where })
    txMock.insert.mockReturnValue({ values: txMock.values })

    const transactionFn = jest.fn().mockImplementation(async (cb: (tx: typeof txMock) => Promise<void>) => {
      await cb(txMock)
    })

    mockDb = {
      select: selectFn,
      update: updateFn,
      transaction: transactionFn,
    }
    updateFn.mockReturnValue({ set: setFn })
    setFn.mockReturnValue({ where: whereFn })
    whereFn.mockResolvedValue(undefined)

    mockR2 = { deleteMany: jest.fn().mockResolvedValue(undefined) }

    const module = await Test.createTestingModule({
      providers: [
        ErasureProcessor,
        { provide: DRIZZLE, useValue: mockDb },
        { provide: R2Service, useValue: mockR2 },
      ],
    }).compile()

    processor = module.get(ErasureProcessor)
  })

  it('marks job running then ready', async () => {
    await processor.process(
      makeJob({ tenantId: TENANT_ID, contactId: CONTACT_ID, jobRecordId: JOB_RECORD_ID }),
    )

    // update called twice: once for 'running', once for 'ready'
    expect(mockDb['update']).toHaveBeenCalledTimes(2)
  })

  it('deletes R2 objects for all 3 attachments', async () => {
    await processor.process(
      makeJob({ tenantId: TENANT_ID, contactId: CONTACT_ID, jobRecordId: JOB_RECORD_ID }),
    )

    expect(mockR2.deleteMany).toHaveBeenCalledWith(ATT_R2_KEYS)
  })

  it('runs deletion inside a transaction', async () => {
    await processor.process(
      makeJob({ tenantId: TENANT_ID, contactId: CONTACT_ID, jobRecordId: JOB_RECORD_ID }),
    )

    expect(mockDb['transaction']).toHaveBeenCalledTimes(1)
  })

  it('skips R2 deletion when no attachments exist', async () => {
    let call = 0
    mockDb['select'] = jest.fn().mockImplementation(() => ({
      from: jest.fn().mockReturnThis(),
      where: jest.fn().mockImplementation(() => {
        call++
        if (call === 1) return Promise.resolve(CONV_IDS.map((id) => ({ id })))
        if (call === 2) return Promise.resolve(MSG_IDS.map((id) => ({ id })))
        return Promise.resolve([]) // no attachments
      }),
    }))

    await processor.process(
      makeJob({ tenantId: TENANT_ID, contactId: CONTACT_ID, jobRecordId: JOB_RECORD_ID }),
    )

    expect(mockR2.deleteMany).not.toHaveBeenCalled()
  })

  it('skips conversation/message queries when contact has no conversations', async () => {
    mockDb['select'] = jest.fn().mockImplementation(() => ({
      from: jest.fn().mockReturnThis(),
      where: jest.fn().mockResolvedValue([]), // no conversations
    }))

    await processor.process(
      makeJob({ tenantId: TENANT_ID, contactId: CONTACT_ID, jobRecordId: JOB_RECORD_ID }),
    )

    expect(mockR2.deleteMany).not.toHaveBeenCalled()
    expect(mockDb['transaction']).toHaveBeenCalledTimes(1)
  })
})
