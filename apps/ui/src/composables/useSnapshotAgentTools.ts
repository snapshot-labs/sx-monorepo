import { getNetwork, metadataNetwork } from '@/networks';
import { HUB_URLS } from '@/networks/offchain';

export function useSnapshotAgentTools() {
  const { isWhiteLabel, space } = useWhiteLabel();
  // Only in browsers with WebMCP, and the tools load only there. Not yet on
  // an organization's own domain, whose routes these tools don't follow
  if (!('modelContext' in document) || (isWhiteLabel.value && !space.value)) {
    return;
  }

  const { web3 } = useWeb3();
  const { preparedVote } = usePreparedVote();
  const { createDraft } = useEditor();
  const { push } = useAppRouter();
  const controller = new AbortController();
  onScopeDispose(() => controller.abort());

  import('@/helpers/snapshotAgentTools').then(({ registerSnapshotTools }) =>
    registerSnapshotTools(
      {
        // Once a wallet the person used before has reconnected
        account: async () => {
          await until(() => web3.value.authLoading).toBe(false, {
            timeout: 10_000
          });
          return web3.value.account;
        },
        hubUrl: HUB_URLS[metadataNetwork]!,
        networkId: metadataNetwork,
        // The routes of a space's own domain have no space to pick
        onlySpace: space.value
          ? `${space.value.network}:${space.value.id}`
          : undefined,
        // Offchain proposals don't depend on the current block
        loadProposal: (space, id) =>
          getNetwork(metadataNetwork).api.loadProposal(space, id, 0),
        prepareVote: vote => (preparedVote.value = vote),
        createDraft,
        push
      },
      controller.signal
    )
  );
}
