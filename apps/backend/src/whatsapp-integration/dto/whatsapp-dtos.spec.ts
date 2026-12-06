import { validateSync } from 'class-validator';
import { SenderDto } from './sender.dto';
import { SessionDto } from './session.dto';

describe('WhatsApp request validation', () => {
  it('accepts a session and a sender without a display name', () => {
    const link = Object.assign(new SessionDto(), { session: 'agency_1-test' });
    const sender = Object.assign(new SenderDto(), link, {
      chat_id: '1234567@c.us',
    });
    expect(validateSync(link)).toEqual([]);
    expect(validateSync(sender)).toEqual([]);
  });

  it('applies the session, chat ID and name constraints to sender requests', () => {
    const sender = Object.assign(new SenderDto(), {
      session: 'a'.repeat(65),
      chat_id: '123@c.us',
      name: 'a'.repeat(151),
    });
    expect(
      validateSync(sender)
        .map((error) => error.property)
        .sort(),
    ).toEqual(['chat_id', 'name', 'session']);
  });
});
