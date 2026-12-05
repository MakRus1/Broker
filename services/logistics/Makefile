# Все команды выполняются единообразно из корня монорепозитория.
SERVICE := logistics
ROOT := $(abspath ../..)
.DEFAULT_GOAL := help
%:
	$(MAKE) -C $(ROOT) $@ SERVICE=$(SERVICE)
