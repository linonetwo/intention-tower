use std::collections::HashMap;

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct EconomyAsset {
    pub item_id: String,
    pub owner_id: Option<String>,
    pub supply: f64,
    pub unit_price: f64,
    pub demand: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EconomyTransaction {
    pub tick: u64,
    pub item_id: String,
    pub seller_id: String,
    pub buyer_id: String,
    pub quantity: f64,
    pub total_price: f64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct EconomyState {
    pub accounts: HashMap<String, f64>,
    pub holdings: HashMap<String, HashMap<String, f64>>,
    pub assets: HashMap<String, EconomyAsset>,
    pub transactions: Vec<EconomyTransaction>,
    #[serde(default)]
    pub markets: HashMap<String, FactoryMarket>,
}

/// Per-product factory terms and the actual production expenditures. Sales
/// are recorded solely in the ordinary trade ledger, never credited here.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FactoryMarket {
    pub factory_id: String,
    pub desire_schema_id: String,
    pub min_demanders: u32,
    pub opening_cost: f64,
    pub batch_cost: f64,
    pub batch_size: u32,
    pub opened: bool,
    pub units_produced: u32,
    pub costs_incurred: f64,
}
