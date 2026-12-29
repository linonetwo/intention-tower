use std::sync::Arc;

use intention_tower_game_lib::test_server::{run_test_server, TestServerState};

#[tokio::main]
async fn main() {
    if std::env::args().nth(1).as_deref() == Some("--check-level") {
        let dir = std::env::args_os().nth(2).expect("--check-level DIRECTORY");
        if let Err(error) = intention_tower_game_lib::level_loader::load_level_from_path(dir.as_ref()) {
            eprintln!("{error}");
            std::process::exit(1);
        }
        return;
    }
    let port = std::env::var("TEST_PORT")
        .ok()
        .and_then(|value| value.parse().ok())
        .unwrap_or(9222);
    run_test_server(Arc::new(TestServerState::new()), port).await;
}
