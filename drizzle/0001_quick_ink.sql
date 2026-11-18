CREATE TABLE `exchange_rate_observations` (
	`id` int AUTO_INCREMENT NOT NULL,
	`pair` varchar(16) NOT NULL,
	`baseCurrency` varchar(3) NOT NULL,
	`quoteCurrency` varchar(3) NOT NULL,
	`observedAt` timestamp NOT NULL,
	`closeRate` double NOT NULL,
	`source` varchar(128) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `exchange_rate_observations_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `forecast_runs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`pair` varchar(16) NOT NULL,
	`horizonDays` int NOT NULL,
	`method` varchar(128) NOT NULL,
	`lookbackDays` int NOT NULL,
	`generatedAt` timestamp NOT NULL DEFAULT (now()),
	`latestObservationAt` timestamp NOT NULL,
	`currentRate` double NOT NULL,
	`predictedEndRate` double NOT NULL,
	`direction` enum('up','down','flat') NOT NULL,
	`confidenceLow` double NOT NULL,
	`confidenceHigh` double NOT NULL,
	`rmse` double NOT NULL,
	`mape` double NOT NULL,
	`predictionsJson` text NOT NULL,
	`assumptions` text NOT NULL,
	CONSTRAINT `forecast_runs_id` PRIMARY KEY(`id`)
);
