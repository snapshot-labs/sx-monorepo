import { afterEach, describe, expect, it, vi } from 'vitest';
import StarknetInjectedConnector from '../../src/connectors/starknetInjected';

const ADDRESS =
  '0x0718505b87b5a448205ae22ac84a21b9e568b532ed95285c4c03973f8b1a73e8';
const CALL = { contractAddress: '0x1', entrypoint: 'vote', calldata: ['1'] };

// Bramble injects a frozen wallet without `account` and `provider`.
function createBramble({ isAuthorized = true } = {}) {
  return Object.freeze({
    id: 'bramble',
    name: 'Bramble',
    icon: 'data:image/svg+xml;base64,AAAA',
    version: '0.10.8',
    isConnected: true,
    isPreauthorized: vi.fn(async () => isAuthorized),
    enable: vi.fn(async () => [ADDRESS]),
    request: vi.fn(async () => ({ transaction_hash: '0x1' })),
    on: vi.fn(),
    off: vi.fn()
  });
}

// Same members and behavior as the wallet Xverse 2.12.1 injects: it has no
// `isPreauthorized`, keeps its permission in memory and sets its own account
// when enabled.
function createXverse() {
  const account = { address: ADDRESS, execute: vi.fn() };
  const wallet = {
    id: 'xverse',
    name: 'Xverse Wallet',
    icon: 'data:image/svg+xml;base64,BBBB',
    version: '2.12.1',
    account: undefined as typeof account | undefined,
    provider: {},
    isConnected: false,
    request: vi.fn(async function (this: any, { type }: { type: string }) {
      if (type === 'wallet_getPermissions') {
        return this.isConnected ? ['accounts'] : [];
      }
      if (type === 'wallet_requestAccounts') {
        Object.assign(this, { isConnected: true, account });
        return [ADDRESS];
      }
      throw new Error('Not implemented');
    }),
    enable() {
      return this.request({ type: 'wallet_requestAccounts' });
    },
    on: vi.fn(),
    off: vi.fn()
  };

  return { wallet, account };
}

function createConnector(id: string, wallet: unknown, isSilent = false) {
  vi.stubGlobal('window', { [`starknet_${id}`]: wallet });

  return new StarknetInjectedConnector({ id, isSilent });
}

describe('StarknetInjectedConnector', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('should have no name when the wallet is not installed', async () => {
    const connector = createConnector('xverse', undefined);

    expect(connector.name).toBe('');
    await expect(connector.connect()).rejects.toThrow(
      'xverse is not installed'
    );
  });

  it('should take its name and icon from the wallet', () => {
    const connector = createConnector('xverse', createXverse().wallet);

    expect(connector.name).toBe('Xverse Wallet');
    expect(connector.icon).toEqual({
      dark: 'data:image/svg+xml;base64,BBBB',
      light: 'data:image/svg+xml;base64,BBBB'
    });
  });

  describe('Bramble', () => {
    it('should add an account that goes through the wallet', async () => {
      const bramble = createBramble();
      const connector = createConnector('bramble', bramble);

      await expect(connector.connect()).resolves.toEqual({ account: ADDRESS });

      const { wallet } = connector;
      expect(wallet).not.toBe(bramble);
      expect(wallet.id).toBe('bramble');
      expect(wallet.isConnected).toBe(true);
      expect(wallet.account.address).toBe(ADDRESS);

      await wallet.account.execute([CALL]);

      expect(bramble.request).toHaveBeenCalledWith({
        type: 'wallet_addInvokeTransaction',
        params: {
          calls: [
            { contract_address: '0x1', entry_point: 'vote', calldata: ['1'] }
          ]
        }
      });
      expect(bramble.isPreauthorized).not.toHaveBeenCalled();
    });

    it('should reconnect silently when the site is authorized', async () => {
      const bramble = createBramble();
      const connector = createConnector('bramble', bramble, true);

      await expect(connector.connect()).resolves.toEqual({ account: ADDRESS });
      expect(bramble.isPreauthorized).toHaveBeenCalledOnce();
    });

    it('should not prompt on a silent reconnect when the site is not authorized', async () => {
      const bramble = createBramble({ isAuthorized: false });
      const connector = createConnector('bramble', bramble, true);

      await expect(connector.connect()).rejects.toThrow(
        'Bramble is not authorized'
      );
      expect(bramble.enable).not.toHaveBeenCalled();
    });
  });

  describe('Xverse', () => {
    it('should use the account the wallet sets itself', async () => {
      const { wallet, account } = createXverse();
      const connector = createConnector('xverse', wallet);

      await expect(connector.connect()).resolves.toEqual({ account: ADDRESS });

      expect(connector.wallet).toBe(wallet);
      expect(connector.wallet.account).toBe(account);
      expect(connector.wallet.isConnected).toBe(true);
      expect(wallet.request.mock.calls).toEqual([
        [{ type: 'wallet_requestAccounts' }]
      ]);
    });

    it('should not prompt on a silent reconnect after a page reload', async () => {
      const { wallet } = createXverse();
      const connector = createConnector('xverse', wallet, true);

      await expect(connector.connect()).rejects.toThrow(
        'Xverse Wallet is not authorized'
      );
      expect(wallet.request.mock.calls).toEqual([
        [{ type: 'wallet_getPermissions' }]
      ]);
    });

    it('should reconnect silently while the page keeps its permission', async () => {
      const { wallet } = createXverse();
      await createConnector('xverse', wallet).connect();

      const connector = createConnector('xverse', wallet, true);

      await expect(connector.connect()).resolves.toEqual({ account: ADDRESS });
    });

    it.each([undefined, null, 'no-accounts', { accounts: true }])(
      'should not be authorized when the permissions are %j',
      async permissions => {
        const { wallet } = createXverse();
        wallet.request.mockResolvedValueOnce(permissions);
        const connector = createConnector('xverse', wallet, true);

        await expect(connector.connect()).rejects.toThrow(
          'Xverse Wallet is not authorized'
        );
      }
    );

    it('should fail when the user rejects the connection', async () => {
      const { wallet } = createXverse();
      wallet.request.mockRejectedValueOnce(new Error('User rejected'));
      const connector = createConnector('xverse', wallet);

      await expect(connector.connect()).rejects.toThrow('User rejected');
      expect(connector.wallet).toBeUndefined();
    });
  });
});
