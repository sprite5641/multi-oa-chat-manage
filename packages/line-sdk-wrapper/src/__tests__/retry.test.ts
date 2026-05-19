import { withRetry } from '../retry';

describe('withRetry', () => {
  it('resolves immediately on success', async () => {
    const fn = jest.fn().mockResolvedValue('ok');
    await expect(withRetry(fn)).resolves.toBe('ok');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('retries up to 3 times on 429 then throws', async () => {
    const err = Object.assign(new Error('rate limited'), { status: 429, headers: { 'retry-after': '0' } });
    const fn = jest.fn().mockRejectedValue(err);
    await expect(withRetry(fn)).rejects.toMatchObject({ status: 429 });
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it('does not retry on non-429 errors', async () => {
    const err = Object.assign(new Error('server error'), { status: 500 });
    const fn = jest.fn().mockRejectedValue(err);
    await expect(withRetry(fn)).rejects.toMatchObject({ status: 500 });
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('succeeds on second attempt after 429', async () => {
    const err = Object.assign(new Error('rate limited'), { status: 429, headers: { 'retry-after': '0' } });
    const fn = jest.fn().mockRejectedValueOnce(err).mockResolvedValue('ok');
    await expect(withRetry(fn)).resolves.toBe('ok');
    expect(fn).toHaveBeenCalledTimes(2);
  });
});
