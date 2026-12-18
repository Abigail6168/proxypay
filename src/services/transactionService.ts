import { PoolClient } from "pg";
import { isPrimaryHealthy, pool } from "../config/database";
import { TransactionModel, TransactionStatus } from "../models/transaction";

export const MIN_WITHDRAWAL_AMOUNT = 1;

async function withTransaction<T>(
  work: (client: PoolClient) => Promise<T>,
): Promise<T> {
  if (!isPrimaryHealthy()) {
    throw new Error("Primary database unavailable");
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL SERIALIZABLE");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export class TransactionService {
  constructor(private txModel: TransactionModel) {}

  async findByUserId(userId: string) {
    return await this.txModel.findByUserId(userId);
  }

  // ============================================================================
  // WITHDRAWAL LOGIC
  // ============================================================================
  async withdraw(payload: { userId: string; amount: number; currency: string; [key: string]: any }) {
    if (payload.amount < MIN_WITHDRAWAL_AMOUNT) {
      throw new Error("Amount too small");
    }

    return withTransaction(async (client) => {
      const transaction = await this.txModel.create(
        {
          ...payload,
          type: "withdraw",
          status: TransactionStatus.Pending,
          provider: payload.provider ?? "mtn",
          phoneNumber: payload.phoneNumber ?? "",
          stellarAddress: payload.stellarAddress ?? "",
        },
        client,
      );

      return { success: true, transaction };
    });
  }
}