import { isAddress } from '@ethersproject/address';
import { hexZeroPad } from '@ethersproject/bytes';
import { Contract } from '@ethersproject/contracts';
import { Provider, Web3Provider } from '@ethersproject/providers';
import { formatBytes32String } from '@ethersproject/strings';
import {
  clients,
  createEvmConfig,
  evmNetworks,
  getEvmStrategy,
  GovernorBravoAuthenticator,
  OpenZeppelinAuthenticator,
  ProtocolID
} from '@snapshot-labs/sx';
import { APE_GAS_CONFIGS } from '@/helpers/constants';
import { getIsContract as _getIsContract } from '@/helpers/contracts';
import { getSwapLink } from '@/helpers/link';
import { executionCall, getRelayerInfo, MANA_URL } from '@/helpers/mana';
import Multicaller from '@/helpers/multicaller';
import { getProvider } from '@/helpers/provider';
import {
  convertToMetaTransactions,
  getContractCallFormArgs
} from '@/helpers/transactions';
import {
  compareAddresses,
  createErc1155Metadata,
  getChainIdKind,
  getSalt
} from '@/helpers/utils';
import { verifyNetwork } from '@/helpers/walletNetworks';
import { WHITELIST_SERVER_URL } from '@/helpers/whitelistServer';
import {
  buildMetadata,
  createStrategyPicker,
  getExecutionData,
  getSdkChoice,
  parseStrategyMetadata
} from '@/networks/common/helpers';
import {
  ConnectorType,
  ExecutionInfo,
  NetworkActions,
  NetworkHelpers,
  SnapshotInfo,
  StrategyConfig,
  VotingPower
} from '@/networks/types';
import {
  ChainId,
  Choice,
  DelegationType,
  NetworkID,
  Privacy,
  Proposal,
  Space,
  SpaceMetadata,
  SpaceMetadataDelegation,
  StrategyParsedMetadata,
  Transaction,
  VoteType
} from '@/types';
import { EDITOR_APP_NAME } from '../common/constants';

export function createActions(
  provider: Provider,
  helpers: NetworkHelpers,
  networkId: NetworkID
): NetworkActions {
  const networkConfig = createEvmConfig(
    evmNetworks[networkId as keyof typeof evmNetworks]
  );
  const { incoProxyFactory, incoMasterSpace } =
    evmNetworks[networkId as keyof typeof evmNetworks].Meta;
  const votingPowerV2 =
    evmNetworks[networkId as keyof typeof evmNetworks].ProposalValidations
      .VotingPowerV2;
  const oracleStrategy =
    evmNetworks[networkId as keyof typeof evmNetworks].Strategies.Oracle;

  const pickAuthenticatorAndStrategies = createStrategyPicker({
    helpers
  });

  const { eip712ChainId: chainId } = networkConfig;
  const clientOpts = {
    networkConfig,
    whitelistServerUrl: WHITELIST_SERVER_URL,
    provider
  };

  const client = new clients.EvmEthereumTx(clientOpts);
  const incoDeployClient =
    incoProxyFactory && incoMasterSpace
      ? new clients.EvmEthereumTx({
          ...clientOpts,
          networkConfig: {
            ...networkConfig,
            proxyFactory: incoProxyFactory,
            masterSpace: incoMasterSpace
          }
        })
      : null;

  function getDeployClient(protocol: ProtocolID) {
    if (protocol !== 'snapshot-x-inco') return client;
    if (!incoDeployClient) {
      throw new Error(`snapshot-x-inco is not available on ${networkId}`);
    }

    return incoDeployClient;
  }
  const openZeppelinClient = new clients.OpenZeppelinEthereumTx();
  const openZeppelinSigClient = new clients.OpenZeppelinEthereumSig({
    chainId: networkConfig.eip712ChainId
  });
  const governorBravoClient = new clients.GovernorBravoEthereumTx();
  const governorBravoSigClient = new clients.GovernorBravoEthereumSig({
    chainId
  });
  const ethSigClient = new clients.EvmEthereumSig({
    ...clientOpts,
    manaUrl: MANA_URL
  });

  const getIsContract = async (
    address: string,
    connectorType: ConnectorType
  ) => {
    if (connectorType === 'sequence') {
      // NOTE: Sequence WaaS wallet is always a contract, this will save a request, but also
      // handles case where the wallet is not deployed yet (it will be deployed as part of signing flow).
      return true;
    }

    return _getIsContract(provider, address);
  };

  /**
   * Get signer from Web3 provider with ENS resolver on mainnet
   * @param web3 Web3 provider
   * @returns signer with ENS resolver on mainnet
   */
  const getSigner = (web3: Web3Provider) => {
    const signer = web3.getSigner();
    signer.provider.getResolver = (value: string) => {
      return getProvider(1).getResolver(value);
    };

    return signer;
  };

  const buildUpdateSettingsInput = async (
    space: Space,
    metadata: SpaceMetadata,
    authenticatorsToAdd: StrategyConfig[],
    authenticatorsToRemove: number[],
    votingStrategiesToAdd: StrategyConfig[],
    votingStrategiesToRemove: number[],
    validationStrategy: StrategyConfig,
    executionStrategies: StrategyConfig[],
    votingDelay: number | null,
    minVotingDuration: number | null,
    maxVotingDuration: number | null
  ) => {
    const pinned = await helpers.pin(
      createErc1155Metadata(metadata, {
        execution_strategies: executionStrategies.map(config => config.address),
        execution_strategies_types: executionStrategies.map(
          config => config.type
        ),
        execution_destinations: executionStrategies.map(
          (_, i) => space.executors_destinations[i] ?? ''
        )
      })
    );

    const metadataUris = await Promise.all(
      votingStrategiesToAdd.map(config => buildMetadata(helpers, config))
    );

    const proposalValidationStrategyMetadataUri = await buildMetadata(
      helpers,
      validationStrategy
    );

    return {
      metadataUri: `ipfs://${pinned.cid}`,
      authenticatorsToAdd: authenticatorsToAdd.map(config => config.address),
      authenticatorsToRemove: space.authenticators.filter(
        (authenticator, index) => authenticatorsToRemove.includes(index)
      ),
      votingStrategiesToAdd: await Promise.all(
        votingStrategiesToAdd.map(async config => ({
          addr: config.address,
          params: config.generateParams
            ? (await config.generateParams(config.params))[0]
            : '0x'
        }))
      ),
      votingStrategiesToRemove: votingStrategiesToRemove.map(
        index => space.strategies_indices[index]
      ),
      votingStrategyMetadataUrisToAdd: metadataUris,
      proposalValidationStrategy: {
        addr: validationStrategy.address,
        params: validationStrategy.generateParams
          ? (
              await validationStrategy.generateParams(validationStrategy.params)
            )[0]
          : '0x'
      },
      proposalValidationStrategyMetadataUri,
      votingDelay: votingDelay !== null ? votingDelay : undefined,
      minVotingDuration:
        minVotingDuration !== null ? minVotingDuration : undefined,
      maxVotingDuration:
        maxVotingDuration !== null ? maxVotingDuration : undefined
    };
  };

  return {
    async predictSpaceAddress(web3: Web3Provider, { salt, protocol }) {
      await verifyNetwork(web3, chainId);

      return getDeployClient(protocol).predictSpaceAddress({
        signer: getSigner(web3),
        saltNonce: salt
      });
    },
    async deployDependency(
      web3: Web3Provider,
      connectorType: ConnectorType,
      params: {
        protocol: ProtocolID;
        controller: string;
        spaceAddress: string;
        strategy: StrategyConfig;
      }
    ) {
      await verifyNetwork(web3, chainId);

      if (!params.strategy.deploy) {
        throw new Error('This strategy is not deployable');
      }

      return params.strategy.deploy(
        getDeployClient(params.protocol),
        web3,
        params.controller,
        params.spaceAddress,
        params.strategy.params
      );
    },
    async createSpace(
      web3: Web3Provider,
      salt: string,
      params: {
        protocol: ProtocolID;
        controller: string;
        votingDelay: number;
        minVotingDuration: number;
        maxVotingDuration: number;
        authenticators: StrategyConfig[];
        validationStrategy: StrategyConfig;
        votingStrategies: StrategyConfig[];
        executionStrategies: StrategyConfig[];
        executionDestinations: string[];
        metadata: SpaceMetadata;
      }
    ) {
      await verifyNetwork(web3, chainId);

      const pinned = await helpers.pin(
        createErc1155Metadata(params.metadata, {
          execution_strategies: params.executionStrategies.map(
            config => config.address
          ),
          execution_strategies_types: params.executionStrategies.map(
            config => config.type
          ),
          execution_destinations: params.executionDestinations
        })
      );

      const metadataUris = await Promise.all(
        params.votingStrategies.map(config => buildMetadata(helpers, config))
      );

      const proposalValidationStrategyMetadataUri = await buildMetadata(
        helpers,
        params.validationStrategy
      );

      const response = await getDeployClient(params.protocol).deploySpace({
        signer: getSigner(web3),
        saltNonce: salt,
        params: {
          ...params,
          authenticators: params.authenticators.map(config => config.address),
          votingStrategies: await Promise.all(
            params.votingStrategies.map(async config => ({
              addr: config.address,
              params: config.generateParams
                ? (await config.generateParams(config.params))[0]
                : '0x'
            }))
          ),
          votingStrategiesMetadata: metadataUris,
          proposalValidationStrategy: {
            addr: params.validationStrategy.address,
            params: params.validationStrategy.generateParams
              ? (
                  await params.validationStrategy.generateParams(
                    params.validationStrategy.params
                  )
                )[0]
              : '0x'
          },
          metadataUri: `ipfs://${pinned.cid}`,
          proposalValidationStrategyMetadataUri,
          daoUri: ''
        }
      });

      return { txId: response.txId };
    },
    propose: async (
      web3: Web3Provider,
      connectorType: ConnectorType,
      account: string,
      space: Space,
      title: string,
      body: string,
      discussion: string,
      type: VoteType,
      choices: string[],
      privacy: Privacy,
      labels: string[],
      app: string,
      created: number,
      start: number,
      min_end: number,
      max_end: number,
      executions: ExecutionInfo[] | null
    ) => {
      await verifyNetwork(web3, chainId);
      const signer = getSigner(web3);

      const executionInfo = executions?.find(
        execution => execution.transactions.length > 0
      );

      if (space.protocol === 'governor-bravo') {
        return governorBravoClient.propose({
          signer,
          envelope: {
            data: {
              spaceId: space.id,
              title,
              body,
              executions: executionInfo?.transactions ?? []
            }
          }
        });
      }

      if (space.protocol === '@openzeppelin/governor') {
        return openZeppelinClient.propose({
          signer,
          envelope: {
            data: {
              spaceId: space.id,
              title,
              body,
              executions: executionInfo?.transactions ?? []
            }
          }
        });
      }

      const pinned = await helpers.pin({
        title,
        body,
        discussion,
        type,
        app: app || EDITOR_APP_NAME,
        choices: choices.filter(c => !!c),
        labels,
        execution: executionInfo?.transactions ?? []
      });
      if (!pinned || !pinned.cid) return false;
      console.log('IPFS', pinned);

      const isContract = await getIsContract(account, connectorType);

      const relayer = await getRelayerInfo(space.id, space.network, provider);

      const { relayerType, authenticator, strategies } =
        pickAuthenticatorAndStrategies({
          authenticators: space.authenticators,
          strategies: space.voting_power_validation_strategy_strategies,
          strategiesIndices:
            space.voting_power_validation_strategy_strategies.map((_, i) => i),
          connectorType,
          isContract,
          hasReason: false,
          ignoreRelayer: !relayer?.hasMinimumBalance
        });

      let selectedExecutionStrategy;
      if (executionInfo) {
        selectedExecutionStrategy = {
          addr: executionInfo.strategyAddress,
          params: getExecutionData(
            space,
            executionInfo.strategyAddress,
            executionInfo.destinationAddress,
            convertToMetaTransactions(executionInfo.transactions)
          ).executionParams[0]
        };
      } else {
        selectedExecutionStrategy = {
          addr: '0x0000000000000000000000000000000000000000',
          params: '0x'
        };
      }

      const strategiesWithMetadata = await Promise.all(
        strategies.map(async strategy => {
          const params =
            space.voting_power_validation_strategy_strategies_params[
              strategy.paramsIndex
            ];

          const metadata = await parseStrategyMetadata(
            space.voting_power_validation_strategies_parsed_metadata[
              strategy.index
            ].payload
          );

          return {
            ...strategy,
            params,
            metadata
          };
        })
      );

      const data = {
        space: space.id,
        authenticator,
        strategies: strategiesWithMetadata,
        executionStrategy: selectedExecutionStrategy,
        metadataUri: `ipfs://${pinned.cid}`,
        // V2 takes a block to read voting power at, 0 for the block the proposal lands in
        ...(votingPowerV2 &&
          compareAddresses(space.validation_strategy, votingPowerV2) && {
            blockNumber:
              oracleStrategy &&
              strategiesWithMetadata.some(s =>
                compareAddresses(s.address, oracleStrategy)
              )
                ? // The safe head, as for the proposition power shown before: the oracle signs the block before it
                  (await provider.getBlock('safe')).number
                : 0
          })
      };

      if (relayerType === 'evm') {
        return ethSigClient.propose({
          signer,
          data
        });
      }

      return client.propose(
        {
          signer,
          envelope: {
            data
          }
        },
        {
          noWait: isContract && connectorType !== 'sequence'
        }
      );
    },
    async updateProposal(
      web3: Web3Provider,
      connectorType: ConnectorType,
      account: string,
      space: Space,
      proposalId: Proposal,
      title: string,
      body: string,
      discussion: string,
      type: VoteType,
      choices: string[],
      privacy: Privacy,
      labels: string[],
      executions: ExecutionInfo[] | null
    ) {
      await verifyNetwork(web3, chainId);

      const executionInfo = executions?.find(
        execution => execution.transactions.length > 0
      );
      const pinned = await helpers.pin({
        title,
        body,
        discussion,
        type,
        choices: choices.filter(c => !!c),
        labels,
        execution: executionInfo?.transactions ?? []
      });
      if (!pinned || !pinned.cid) return false;
      console.log('IPFS', pinned);

      const isContract = await getIsContract(account, connectorType);

      const relayer = await getRelayerInfo(space.id, space.network, provider);

      const { relayerType, authenticator } = pickAuthenticatorAndStrategies({
        authenticators: space.authenticators,
        strategies: space.voting_power_validation_strategy_strategies,
        strategiesIndices:
          space.voting_power_validation_strategy_strategies.map((_, i) => i),
        connectorType,
        isContract,
        hasReason: false,
        ignoreRelayer: !relayer?.hasMinimumBalance
      });

      let selectedExecutionStrategy;
      if (executionInfo) {
        selectedExecutionStrategy = {
          addr: executionInfo.strategyAddress,
          params: getExecutionData(
            space,
            executionInfo.strategyAddress,
            executionInfo.destinationAddress,
            convertToMetaTransactions(executionInfo.transactions)
          ).executionParams[0]
        };
      } else {
        selectedExecutionStrategy = {
          addr: '0x0000000000000000000000000000000000000000',
          params: '0x'
        };
      }

      const data = {
        space: space.id,
        proposal: Number(proposalId.proposal_id),
        authenticator,
        executionStrategy: selectedExecutionStrategy,
        metadataUri: `ipfs://${pinned.cid}`
      };

      const signer = getSigner(web3);

      if (relayerType === 'evm') {
        return ethSigClient.updateProposal({
          signer,
          data
        });
      }

      return client.updateProposal(
        {
          signer,
          envelope: {
            data
          }
        },
        { noWait: isContract && connectorType !== 'sequence' }
      );
    },
    flagProposal: () => {
      throw new Error('Not implemented');
    },
    cancelProposal: async (
      web3: Web3Provider,
      connectorType: ConnectorType,
      account: string,
      proposal: Proposal
    ) => {
      await verifyNetwork(web3, chainId);

      const signer = getSigner(web3);

      const address = await signer.getAddress();
      const isContract = await getIsContract(address, connectorType);

      return client.cancel(
        {
          signer,
          space: proposal.space.id,
          proposal: Number(proposal.proposal_id)
        },
        { noWait: isContract && connectorType !== 'sequence' }
      );
    },
    vote: async (
      web3: Web3Provider,
      connectorType: ConnectorType,
      account: string,
      proposal: Proposal,
      choice: Choice,
      reason: string
    ) => {
      await verifyNetwork(web3, chainId);
      const signer = getSigner(web3);

      const isContract = await getIsContract(account, connectorType);

      const relayer = await getRelayerInfo(
        proposal.space.id,
        proposal.network,
        provider
      );

      const { relayerType, authenticator, strategies } =
        pickAuthenticatorAndStrategies({
          authenticators: proposal.space.authenticators,
          strategies: proposal.strategies,
          strategiesIndices: proposal.strategies_indices,
          connectorType,
          isContract,
          hasReason: !!reason,
          ignoreRelayer: !relayer?.hasMinimumBalance
        });

      if (proposal.space.protocol === 'governor-bravo') {
        if (relayerType === 'evm') {
          return governorBravoSigClient.vote({
            signer,
            authenticatorType: authenticator as GovernorBravoAuthenticator,
            data: {
              spaceId: proposal.space.id,
              proposalId: Number(proposal.proposal_id),
              choice: getSdkChoice(choice),
              reason
            }
          });
        }

        return governorBravoClient.vote({
          signer,
          envelope: {
            data: {
              spaceId: proposal.space.id,
              proposalId: Number(proposal.proposal_id),
              choice: getSdkChoice(choice),
              reason
            }
          }
        });
      }

      if (proposal.space.protocol === '@openzeppelin/governor') {
        if (relayerType === 'evm') {
          return openZeppelinSigClient.vote({
            signer,
            authenticatorType: authenticator as OpenZeppelinAuthenticator,
            data: {
              spaceId: proposal.space.id,
              proposalId: proposal.proposal_id,
              choice: getSdkChoice(choice),
              reason
            }
          });
        }

        return openZeppelinClient.vote({
          signer,
          envelope: {
            data: {
              spaceId: proposal.space.id,
              proposalId: proposal.proposal_id,
              choice: getSdkChoice(choice),
              reason
            }
          }
        });
      }

      const strategiesWithMetadata = await Promise.all(
        strategies.map(async strategy => {
          const metadataIndex = proposal.strategies_indices.indexOf(
            strategy.index
          );

          const params = proposal.strategies_params[strategy.paramsIndex];
          const metadata = await parseStrategyMetadata(
            proposal.space.strategies_parsed_metadata[metadataIndex].payload
          );

          return {
            ...strategy,
            params,
            metadata
          };
        })
      );

      let pinned: { cid: string; provider: string } | null = null;
      if (reason) pinned = await helpers.pin({ reason });

      const sdkChoice = getSdkChoice(choice);

      // Bind ciphertext to signer address, not web3 store.
      const isConfidential = proposal.space.protocol === 'snapshot-x-inco';
      let ciphertext: string | undefined;
      let fee: string | undefined;
      if (isConfidential) {
        const { encryptChoice, getVoteFee } = await import('@/helpers/inco');
        const voterAddress = await signer.getAddress();
        // vote() is payable; voter forwards per-vote Inco fee.
        [ciphertext, fee] = await Promise.all([
          encryptChoice({
            space: proposal.space.id,
            voter: voterAddress,
            choice: sdkChoice
          }),
          getVoteFee().then(f => f.toString())
        ]);
      }

      const data = {
        space: proposal.space.id,
        authenticator,
        strategies: strategiesWithMetadata,
        proposal: Number(proposal.proposal_id),
        choice: sdkChoice,
        ...(ciphertext ? { ciphertext } : {}),
        ...(fee !== undefined ? { fee } : {}),
        metadataUri: pinned ? `ipfs://${pinned.cid}` : '',
        chainId
      };

      if (relayerType === 'evm') {
        return ethSigClient.vote({
          signer,
          data
        });
      }

      return client.vote(
        {
          signer,
          envelope: {
            data
          }
        },
        { noWait: isContract && connectorType !== 'sequence' }
      );
    },
    revealResults: async (web3: Web3Provider, proposal: Proposal) => {
      await verifyNetwork(web3, chainId);

      const signer = getSigner(web3);
      const proposalId = Number(proposal.proposal_id);
      const { decryptTallies, getRevealState } = await import('@/helpers/inco');

      const state = await getRevealState({
        space: proposal.space.id,
        proposal: proposalId
      });
      if (state.revealed) {
        throw new Error('Results have already been revealed');
      }

      // requestReveal grants ACL; must mine before decrypt.
      const requestTx = await client.requestReveal({
        signer,
        space: proposal.space.id,
        proposal: proposalId
      });
      if (requestTx) await requestTx.wait();

      const tallies = await decryptTallies({
        space: proposal.space.id,
        proposal: proposalId,
        signer
      });

      return client.finalizeReveal({
        signer,
        space: proposal.space.id,
        proposal: proposalId,
        tallies
      });
    },
    executeTransactions: async (web3: Web3Provider, proposal: Proposal) => {
      await verifyNetwork(web3, chainId);

      if (proposal.space.protocol === 'governor-bravo') {
        return governorBravoClient.queue({
          signer: getSigner(web3),
          spaceId: proposal.space.id,
          proposalId: Number(proposal.proposal_id)
        });
      }

      if (proposal.space.protocol === '@openzeppelin/governor') {
        return openZeppelinClient.queue({
          signer: getSigner(web3),
          spaceId: proposal.space.id,
          descriptionHash: proposal.execution_hash,
          transactions: convertToMetaTransactions(
            proposal.executions[0].transactions
          )
        });
      }

      if (proposal.space.protocol === 'snapshot-x-inco') {
        const proposalId = Number(proposal.proposal_id);
        const { getRevealState } = await import('@/helpers/inco');
        const state = await getRevealState({
          space: proposal.space.id,
          proposal: proposalId
        });

        if (!state.revealed) {
          throw new Error('Results have not been revealed yet');
        }
        if (!state.passed) {
          throw new Error('Proposal has not passed');
        }

        // Vanilla proposals: executionParams must match propose ('0x').
        const executionParams =
          proposal.executions && proposal.executions.length > 0
            ? getExecutionData(
                proposal.space,
                proposal.execution_strategy,
                proposal.execution_destination,
                convertToMetaTransactions(proposal.executions[0].transactions)
              ).executionParams[0]
            : '0x';

        return client.execute({
          signer: getSigner(web3),
          space: proposal.space.id,
          proposal: proposalId,
          executionParams
        });
      }

      const executionData = getExecutionData(
        proposal.space,
        proposal.execution_strategy,
        proposal.execution_destination,
        convertToMetaTransactions(proposal.executions[0].transactions)
      );

      const relayer = await getRelayerInfo(
        proposal.space.id,
        proposal.network,
        provider
      );

      if (relayer?.hasMinimumBalance) {
        return executionCall('eth', chainId, 'execute', {
          space: proposal.space.id,
          proposalId: proposal.proposal_id,
          executionParams: executionData.executionParams[0]
        });
      }

      return client.execute({
        signer: getSigner(web3),
        space: proposal.space.id,
        proposal: Number(proposal.proposal_id),
        executionParams: executionData.executionParams[0]
      });
    },
    executeQueuedProposal: async (web3: Web3Provider, proposal: Proposal) => {
      await verifyNetwork(web3, chainId);

      if (proposal.space.protocol === 'governor-bravo') {
        return governorBravoClient.execute({
          signer: getSigner(web3),
          spaceId: proposal.space.id,
          proposalId: Number(proposal.proposal_id)
        });
      }

      if (proposal.space.protocol === '@openzeppelin/governor') {
        return openZeppelinClient.execute({
          signer: getSigner(web3),
          spaceId: proposal.space.id,
          descriptionHash: proposal.execution_hash,
          transactions: convertToMetaTransactions(
            proposal.executions[0].transactions
          )
        });
      }

      const executionData = getExecutionData(
        proposal.space,
        proposal.execution_strategy,
        proposal.execution_destination,
        convertToMetaTransactions(proposal.executions[0].transactions)
      );

      const relayer = await getRelayerInfo(
        proposal.space.id,
        proposal.network,
        provider
      );

      if (relayer?.hasMinimumBalance) {
        return executionCall('eth', chainId, 'executeQueuedProposal', {
          space: proposal.space.id,
          executionStrategy: proposal.execution_strategy,
          executionParams: executionData.executionParams[0]
        });
      }

      return client.executeQueuedProposal({
        signer: getSigner(web3),
        executionStrategy: proposal.execution_strategy,
        executionParams: executionData.executionParams[0]
      });
    },
    vetoProposal: async (web3: Web3Provider, proposal: Proposal) => {
      await verifyNetwork(web3, chainId);

      return client.vetoExecution({
        signer: getSigner(web3),
        executionStrategy: proposal.execution_strategy,
        executionHash: proposal.execution_hash
      });
    },
    transferOwnership: async (
      web3: Web3Provider,
      connectorType: ConnectorType,
      space: Space,
      owner: string
    ) => {
      await verifyNetwork(web3, chainId);

      const signer = web3.getSigner();

      const address = await signer.getAddress();
      const isContract = await getIsContract(address, connectorType);

      return client.transferOwnership(
        {
          signer,
          space: space.id,
          owner
        },
        { noWait: isContract && connectorType !== 'sequence' }
      );
    },
    delegate: async (
      web3: Web3Provider,
      space: Space,
      networkId: NetworkID,
      delegationType: DelegationType,
      delegatees: string[],
      delegationContract: string,
      chainIdOverride?: ChainId,
      delegateesMetadata?: Record<string, any>
    ) => {
      if (chainIdOverride && getChainIdKind(chainIdOverride) !== 'evm') {
        throw new Error('Chain ID must be a number for EVM networks');
      }

      const currentChainId = Number(chainIdOverride) || chainId;
      await verifyNetwork(web3, currentChainId);

      let contractParams: {
        address: string;
        functionName: string;
        functionParams: any[];
        abi: string[];
      };

      if (delegationType === 'governor-subgraph') {
        const delegatee =
          delegatees[0] ?? '0x0000000000000000000000000000000000000000';

        contractParams = {
          address: delegationContract,
          functionName: 'delegate',
          functionParams: [delegatee],
          abi: ['function delegate(address delegatee)']
        };
      } else if (
        delegationType === 'delegate-registry' ||
        delegationType === 'apechain-delegate-registry'
      ) {
        const contractAddress =
          delegationType === 'delegate-registry'
            ? '0x469788fE6E9E9681C6ebF3bF78e7Fd26Fc015446'
            : APE_GAS_CONFIGS[currentChainId].registryContract;

        const delegationId =
          delegationType === 'delegate-registry'
            ? formatBytes32String(space.id)
            : delegationContract;

        if (delegatees[0]) {
          contractParams = {
            address: contractAddress,
            functionName: 'setDelegate',
            functionParams: [delegationId, delegatees[0]],
            abi: ['function setDelegate(bytes32 id, address delegate)']
          };
        } else {
          contractParams = {
            address: contractAddress,
            functionName: 'clearDelegate',
            functionParams: [delegationId],
            abi: ['function clearDelegate(bytes32 id)']
          };
        }
      } else if (delegationType === 'split-delegation') {
        if (!delegateesMetadata?.expirationDate) {
          throw new Error('Expiration is required for split delegation');
        }

        if (delegateesMetadata?.shares?.length !== delegatees.length) {
          throw new Error('Matching shares are required for split delegation');
        }

        if (delegatees.length) {
          const delegations = delegatees
            .map((address, index) => ({
              delegate: hexZeroPad(address, 32),
              ratio: delegateesMetadata.shares[index]
            }))
            .sort((a, b) => {
              return BigInt(a.delegate) < BigInt(b.delegate) ? -1 : 1;
            });
          contractParams = {
            address: delegationContract,
            functionName: 'setDelegation',
            functionParams: [
              space.id,
              delegations,
              delegateesMetadata.expirationDate
            ],
            abi: [
              'function setDelegation(string context, tuple(bytes32 delegate, uint256 ratio)[] delegation, uint256 expirationTimestamp)'
            ]
          };
        } else {
          contractParams = {
            address: delegationContract,
            functionName: 'clearDelegation',
            functionParams: [space.id],
            abi: ['function clearDelegation(string context)']
          };
        }
      } else {
        throw new Error('Unsupported delegation type');
      }

      const signer = getSigner(web3);

      const votesContract = new Contract(
        contractParams.address,
        contractParams.abi,
        signer
      );

      return votesContract[contractParams.functionName](
        ...contractParams.functionParams
      );
    },
    getDelegatee: async (
      delegation: SpaceMetadataDelegation,
      delegator: string
    ) => {
      const { contractAddress } = delegation;
      if (!contractAddress || !delegation.chainId || !isAddress(delegator)) {
        return null;
      }

      const multi = new Multicaller(
        delegation.chainId,
        getProvider(Number(delegation.chainId)),
        [
          'function decimals() view returns (uint8)',
          'function balanceOf(address account) view returns (uint256)',
          'function delegates(address) view returns (address)'
        ]
      );
      multi.call('decimals', contractAddress, 'decimals');
      multi.call('balanceOf', contractAddress, 'balanceOf', [delegator]);
      multi.call('delegatee', contractAddress, 'delegates', [delegator]);

      const { decimals, balanceOf, delegatee } = await multi.execute();

      return delegatee !== '0x0000000000000000000000000000000000000000'
        ? { address: delegatee, balance: balanceOf.toBigInt(), decimals }
        : null;
    },
    updateSettings: async (
      web3: Web3Provider,
      connectorType: ConnectorType,
      space: Space,
      metadata: SpaceMetadata,
      authenticatorsToAdd: StrategyConfig[],
      authenticatorsToRemove: number[],
      votingStrategiesToAdd: StrategyConfig[],
      votingStrategiesToRemove: number[],
      validationStrategy: StrategyConfig,
      executionStrategies: StrategyConfig[],
      votingDelay: number | null,
      minVotingDuration: number | null,
      maxVotingDuration: number | null
    ) => {
      await verifyNetwork(web3, chainId);

      const address = await web3.getSigner().getAddress();
      const isContract = await getIsContract(address, connectorType);

      const settings = await buildUpdateSettingsInput(
        space,
        metadata,
        authenticatorsToAdd,
        authenticatorsToRemove,
        votingStrategiesToAdd,
        votingStrategiesToRemove,
        validationStrategy,
        executionStrategies,
        votingDelay,
        minVotingDuration,
        maxVotingDuration
      );

      return client.updateSettings(
        {
          signer: getSigner(web3),
          space: space.id,
          settings
        },
        { noWait: isContract && connectorType !== 'sequence' }
      );
    },
    getUpdateSettingsTransaction: async (
      space: Space,
      metadata: SpaceMetadata,
      authenticatorsToAdd: StrategyConfig[],
      authenticatorsToRemove: number[],
      votingStrategiesToAdd: StrategyConfig[],
      votingStrategiesToRemove: number[],
      validationStrategy: StrategyConfig,
      executionStrategies: StrategyConfig[],
      votingDelay: number | null,
      minVotingDuration: number | null,
      maxVotingDuration: number | null
    ): Promise<Transaction> => {
      const settings = await buildUpdateSettingsInput(
        space,
        metadata,
        authenticatorsToAdd,
        authenticatorsToRemove,
        votingStrategiesToAdd,
        votingStrategiesToRemove,
        validationStrategy,
        executionStrategies,
        votingDelay,
        minVotingDuration,
        maxVotingDuration
      );

      const call = client.getUpdateSettingsCall({ settings });

      return {
        _type: 'contractCall',
        to: space.id,
        data: call.data,
        value: '0',
        salt: getSalt(),
        _form: {
          abi: call.abi,
          recipient: space.id,
          method: call.method,
          args: getContractCallFormArgs(call)
        }
      };
    },
    updateSettingsRaw: () => {
      throw new Error('Not implemented');
    },
    createSpaceRaw: () => {
      throw new Error('Not implemented');
    },
    deleteSpace: () => {
      throw new Error('Not implemented');
    },
    send: (envelope: any) => ethSigClient.send(envelope),
    getVotingPower: async (
      spaceId: string,
      strategiesAddresses: string[],
      strategiesParams: any[],
      strategiesMetadata: StrategyParsedMetadata[],
      voterAddress: string,
      snapshotInfo: SnapshotInfo
    ): Promise<VotingPower[]> => {
      const cumulativeDecimals = Math.max(
        ...strategiesMetadata.map(metadata => metadata.decimals ?? 0)
      );

      return Promise.all(
        strategiesAddresses.map(async (address, i) => {
          const strategy = getEvmStrategy(address, networkConfig);
          if (!strategy) {
            return {
              address,
              value: 0n,
              displayDecimals: 0,
              cumulativeDecimals: 0,
              token: null,
              symbol: ''
            };
          }

          const strategyMetadata = await parseStrategyMetadata(
            strategiesMetadata[i].payload
          );

          const value = await strategy.getVotingPower(
            address,
            voterAddress,
            strategyMetadata,
            snapshotInfo.at,
            strategiesParams[i],
            provider
          );

          const token = ['comp', 'ozVotes'].includes(strategy.type)
            ? strategiesParams[i]
            : undefined;
          return {
            address,
            value,
            cumulativeDecimals,
            displayDecimals: strategiesMetadata[i]?.decimals ?? 0,
            symbol: strategiesMetadata[i]?.symbol ?? '',
            token,
            swapLink: getSwapLink(strategy.type, address, chainId)
          };
        })
      );
    },
    followSpace: async () => {},
    unfollowSpace: async () => {},
    updateUser: async () => {},
    updateStatement: async () => {},
    setAlias: async () => {},
    revokeAlias: async () => {}
  };
}
