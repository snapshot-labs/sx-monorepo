import { WalletAccount } from 'starknet';
import { InjectedConnector } from 'starknetkit/injected';

type InjectedWallet = ConstructorParameters<
  typeof WalletAccount
>[0]['walletProvider'] & {
  icon: string;
  enable: () => Promise<[string, ...string[]]>;
  isPreauthorized?: () => Promise<boolean>;
};

/**
 * starknetkit connector for the wallets its InjectedConnector cannot use:
 * Bramble (https://github.com/starknet-innovation/bramble) and Xverse
 * (https://www.xverse.app). Both lack some of the `isPreauthorized`, `account`
 * and `provider` members it reads, so this connector reads the wallet itself
 * and adds a starknet.js account to it. starknetkit only uses the members
 * below.
 */
export default class StarknetInjectedConnector extends InjectedConnector {
  #isSilent: boolean;
  #wallet?: InjectedConnector['wallet'];

  constructor({ id, isSilent }: { id: string; isSilent: boolean }) {
    super({ options: { id } });
    this.#isSilent = isSilent;
  }

  get #injectedWallet(): InjectedWallet | undefined {
    return (window as any)[`starknet_${this.id}`];
  }

  // Empty when the wallet is not installed, which hides it from the modal.
  get name() {
    return this.#injectedWallet?.name ?? '';
  }

  get icon() {
    const icon = this.#injectedWallet?.icon;
    return { dark: icon, light: icon };
  }

  get wallet() {
    return this.#wallet!;
  }

  async connect() {
    const wallet = this.#injectedWallet;
    if (!wallet) throw new Error(`${this.id} is not installed`);
    // A locked wallet holds `enable` until the user approves, so reconnect
    // on page load only when the site is still authorized.
    if (this.#isSilent && !(await this.#isAuthorized(wallet))) {
      throw new Error(`${wallet.name} is not authorized`);
    }

    const [address] = await wallet.enable();
    // The injected wallet can be frozen, so inherit from it to add the
    // account. The app only uses its address, execute and signMessage, which
    // all go through the wallet, so it needs no RPC node.
    this.#wallet = Object.assign(Object.create(wallet), {
      account: new WalletAccount({
        provider: {},
        walletProvider: wallet,
        address
      })
    });

    return { account: address };
  }

  // These wallets have no disconnect request, and the base class would throw.
  async disconnect() {}

  // Xverse has no `isPreauthorized`, only the permissions request.
  async #isAuthorized(wallet: InjectedWallet) {
    if (wallet.isPreauthorized) return wallet.isPreauthorized();

    const permissions: string[] = await wallet.request({
      type: 'wallet_getPermissions'
    });
    return permissions.includes('accounts');
  }
}
