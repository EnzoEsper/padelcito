import { uniqueChannelTopic } from '@/lib/realtime-channel';

describe('uniqueChannelTopic', () => {
  it('gives two screens watching the same post different channels', () => {
    const first = uniqueChannelTopic('post:abc');
    const second = uniqueChannelTopic('post:abc');
    expect(first).not.toBe(second);
    expect(first.startsWith('post:abc:')).toBe(true);
  });
});
