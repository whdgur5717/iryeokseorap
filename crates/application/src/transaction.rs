use crate::{
    resume::{ResumeReader, ResumeWriter},
    version::{VersionReader, VersionWriter},
    Result,
};

pub trait Read: ResumeReader + VersionReader {}
pub trait Write: Read + ResumeWriter + VersionWriter {}

pub trait Database {
    fn read<T>(&self, operation: impl FnOnce(&dyn Read) -> Result<T>) -> Result<T>;
    fn write<T>(&self, operation: impl FnOnce(&dyn Write) -> Result<T>) -> Result<T>;
}
