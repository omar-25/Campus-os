import { RoomTyping } from './room-typing.js';

describe('RoomTyping', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('expires after three seconds and keeps each user online across typing tabs', async () => {
    const publish = vi.fn();
    const typing = new RoomTyping(publish);
    await typing.start('room', 'kareem-tab1', 'kareem', async () => 'Kareem');
    await typing.start('room', 'sara-tab1', 'sara', async () => 'Sara');
    vi.advanceTimersByTime(2000);
    await typing.start('room', 'kareem-tab2', 'kareem', async () => 'Kareem');
    vi.advanceTimersByTime(999);
    expect(typing.snapshot('room').map(({ studentId }) => studentId)).toEqual([
      'kareem',
      'sara',
    ]);
    vi.advanceTimersByTime(1);
    expect(publish.mock.calls).toEqual([
      ['room', { studentId: 'kareem', displayName: 'Kareem' }, true],
      ['room', { studentId: 'sara', displayName: 'Sara' }, true],
      ['room', { studentId: 'sara' }, false],
    ]);
    vi.advanceTimersByTime(2000);
    expect(publish).toHaveBeenLastCalledWith(
      'room',
      { studentId: 'kareem' },
      false,
    );
    expect(typing.snapshot('room')).toEqual([]);
  });

  it('coalesces rapid refreshes and prevents a late authorization from reviving typing', async () => {
    const publish = vi.fn();
    const typing = new RoomTyping(publish);
    const verify = vi.fn(async () => 'Sara');
    await typing.start('room', 'tab', 'sara', verify);
    await typing.start('room', 'tab', 'sara', verify);
    expect(verify).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(1000);
    let allow!: (name: string) => void;
    const start = typing.start(
      'room',
      'tab',
      'sara',
      () =>
        new Promise((resolve) => {
          allow = resolve;
        }),
    );
    typing.clearSocket('tab');
    allow('Sara');
    await start;
    expect(typing.snapshot('room')).toEqual([]);
    expect(publish).toHaveBeenCalledTimes(2);
    expect(publish).toHaveBeenLastCalledWith(
      'room',
      { studentId: 'sara' },
      false,
    );
  });
});
