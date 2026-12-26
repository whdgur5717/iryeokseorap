use super::{check_header, open, sql_error, Sqlite, FILE};
use application::{
    transaction::{Database, Read, Write},
    Error, Result,
};
use rusqlite::{Connection, TransactionBehavior};

pub(super) struct Queries<'a>(pub &'a Connection);

impl Read for Queries<'_> {}
impl Write for Queries<'_> {}

impl Sqlite {
    fn transaction<T>(
        &self,
        behavior: TransactionBehavior,
        operation: impl FnOnce(&Queries<'_>) -> Result<T>,
    ) -> Result<T> {
        let mut db = open(&self.directory.join(FILE))?;
        let tx = db.transaction_with_behavior(behavior).map_err(sql_error)?;
        // 쓰기 잠금을 기다리는 동안 작업 공간이 바뀔 수 있다.
        check_header(&tx)?;
        if !tx
            .prepare("SELECT 1 FROM workspace WHERE singleton = 1 AND id = ?1")
            .map_err(sql_error)?
            .exists([&self.id])
            .map_err(sql_error)?
        {
            return Err(Error::WorkspaceMismatch);
        }
        let result = operation(&Queries(&tx))?;
        tx.commit().map_err(sql_error)?;
        Ok(result)
    }
}

impl Database for Sqlite {
    fn read<T>(&self, operation: impl FnOnce(&dyn Read) -> Result<T>) -> Result<T> {
        self.transaction(TransactionBehavior::Deferred, |tx| operation(tx))
    }

    fn write<T>(&self, operation: impl FnOnce(&dyn Write) -> Result<T>) -> Result<T> {
        self.transaction(TransactionBehavior::Immediate, |tx| operation(tx))
    }
}
