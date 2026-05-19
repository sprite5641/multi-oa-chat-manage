import type { Settings } from 'meilisearch';

// Thai-first language configuration for Meilisearch
// lang-tha tokenizer: Meilisearch auto-detects Thai script (Unicode range ฀-๿).
// separatorTokens splits on Thai zero-width-space and common punctuation.
// stopWords for Thai based on NECTEC research corpus common stop list.
export const MESSAGES_INDEX = 'messages';

export const MESSAGES_INDEX_SETTINGS: Settings = {
  searchableAttributes: [
    'content.text',       // plain text messages
    'content.caption',    // image/file captions
    'contactDisplayName', // contact's LINE display name (denormalized)
  ],
  filterableAttributes: [
    'tenantId',           // mandatory tenant isolation filter
    'conversationId',
    'direction',
    'contentType',
    'createdAt',
  ],
  sortableAttributes: ['createdAt', 'seq'],
  rankingRules: [
    'words',
    'typo',
    'proximity',
    'attribute',
    'sort',
    'exactness',
  ],
  // Thai stop words — common particles and conjunctions
  stopWords: [
    'ที่', 'ใน', 'และ', 'ของ', 'ก็', 'จะ', 'ได้', 'มี', 'เป็น', 'การ',
    'ให้', 'กับ', 'แต่', 'ว่า', 'จาก', 'นี้', 'เพื่อ', 'ไม่', 'คือ', 'นั้น',
    'หรือ', 'ถ้า', 'เมื่อ', 'โดย', 'ทั้ง', 'แล้ว', 'ยัง', 'ต้อง', 'อยู่', 'อีก',
  ],
  // Thai zero-width space (U+200B) + newline as word separators
  separatorTokens: ['​', '\n', '\t'],
};
