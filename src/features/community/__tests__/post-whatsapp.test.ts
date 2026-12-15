import {
  buildOrganizerVerificationMessage,
  buildPostWhatsAppMessage,
} from '@/features/community/post-whatsapp';

const basePost = {
  title: 'Elevia Open',
  venue_name: 'Jockey Club',
  type: 'tournament' as const,
  event_start: '2026-11-01T10:00:00.000Z',
  event_end: null,
};

describe('buildPostWhatsAppMessage', () => {
  it('uses type-specific intent for tournaments', () => {
    const message = buildPostWhatsAppMessage(basePost);
    expect(message).toContain('register for the tournament');
    expect(message).toContain('Elevia Open');
  });

  it('uses training intent for training posts', () => {
    const message = buildPostWhatsAppMessage({ ...basePost, type: 'training' });
    expect(message).toContain('sign up for the training');
  });
});

describe('buildOrganizerVerificationMessage', () => {
  it('includes moderation intro and event title', () => {
    const message = buildOrganizerVerificationMessage(basePost, { label: 'Maria' });
    expect(message).toContain('Padelcito moderation');
    expect(message).toContain('Elevia Open');
    expect(message).toContain('Maria');
  });
});

describe('date-only events', () => {
  it('leaves the time out of the player message', () => {
    const message = buildPostWhatsAppMessage({
      ...basePost,
      event_start: new Date(2026, 10, 1).toISOString(),
      event_start_has_time: false,
    });
    expect(message).not.toMatch(/d{2}:d{2}/);
  });
});
