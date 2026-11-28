import { getNetwork, metadataNetwork } from '@/networks';
import { HUB_URLS } from '@/networks/offchain';

export function useSnapshotAgentTools() {
  // Only in browsers with WebMCP, and the tools load only there
  if (!('modelContext' in document)) return;

  const { web3 } = useWeb3();
  const { preparedVote } = usePreparedVote();
  const { createDraft } = useEditor();
  const { push } = useAppRouter();
  const metaStore = useMetaStore();
  const controller = new AbortController();
  onScopeDispose(() => controller.abort());

  async function loadProposal(space: string, id: string) {
    await metaStore.fetchBlock(metadataNetwork);
    return getNetwork(metadataNetwork).api.loadProposal(
      space,
      id,
      metaStore.getCurrent(metadataNetwork) || 0
    );
  }

  import('@/helpers/snapshotAgentTools').then(({ registerSnapshotTools }) =>
    registerSnapshotTools(
      {
        account: () => web3.value.account,
        hubUrl: HUB_URLS[metadataNetwork]!,
        networkId: metadataNetwork,
        loadProposal,
        prepareVote: vote => (preparedVote.value = vote),
        createDraft,
        push
      },
      controller.signal
    )
  );
}
