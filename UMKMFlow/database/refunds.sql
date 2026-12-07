
USE umkmflow_db;

CREATE TABLE IF NOT EXISTS refunds (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    store_id BIGINT UNSIGNED NOT NULL,
    sale_id BIGINT UNSIGNED NOT NULL,
    user_id BIGINT UNSIGNED NOT NULL,
    refund_number VARCHAR(60) NOT NULL,
    total_amount DECIMAL(15,2) NOT NULL DEFAULT 0,
    reason TEXT NULL,
    refund_method ENUM('cash', 'transfer', 'qris', 'other')
        NOT NULL DEFAULT 'cash',
    status ENUM('completed', 'cancelled')
        NOT NULL DEFAULT 'completed',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    UNIQUE KEY uq_refund_number (refund_number),
    INDEX idx_refunds_store_date (store_id, created_at),
    INDEX idx_refunds_sale (sale_id),

    CONSTRAINT fk_refunds_store
        FOREIGN KEY (store_id) REFERENCES stores(id),
    CONSTRAINT fk_refunds_sale
        FOREIGN KEY (sale_id) REFERENCES sales(id),
    CONSTRAINT fk_refunds_user
        FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


CREATE TABLE IF NOT EXISTS refund_details (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    refund_id BIGINT UNSIGNED NOT NULL,
    sale_detail_id BIGINT UNSIGNED NOT NULL,
    product_id BIGINT UNSIGNED NULL,
    product_name VARCHAR(255) NOT NULL,
    quantity INT UNSIGNED NOT NULL,
    unit_price DECIMAL(15,2) NOT NULL,
    subtotal DECIMAL(15,2) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    INDEX idx_refund_details_refund (refund_id),
    INDEX idx_refund_details_sale_detail (sale_detail_id),

    CONSTRAINT fk_refund_details_refund
        FOREIGN KEY (refund_id) REFERENCES refunds(id)
        ON DELETE CASCADE,
    CONSTRAINT fk_refund_details_sale_detail
        FOREIGN KEY (sale_detail_id) REFERENCES sale_details(id),
    CONSTRAINT fk_refund_details_product
        FOREIGN KEY (product_id) REFERENCES products(id)
        ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
