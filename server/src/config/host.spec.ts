import { warnIfNotLoopback } from './host';

describe('warnIfNotLoopback', () => {
  const warn = jest.fn();
  beforeEach(() => warn.mockClear());

  it.each(['127.0.0.1', 'localhost', '::1'])('AC-16: says nothing for %s', (host) => {
    warnIfNotLoopback(host, { warn });
    expect(warn).not.toHaveBeenCalled();
  });

  it.each(['0.0.0.0', '192.168.1.5', '::'])(
    'AC-16: warns about no authentication for %s',
    (host) => {
      warnIfNotLoopback(host, { warn });
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('no authentication'));
    },
  );
});
