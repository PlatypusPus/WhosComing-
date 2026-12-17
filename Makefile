# Shortcuts. Every line also works on its own, so make is not required.
PYTHON ?= python

.PHONY: setup dev-backend dev-frontend test build validate deploy

setup dev-backend dev-frontend test build validate:
	$(PYTHON) scripts/tasks.py $@

# Prints the plan and stops. To really deploy: make deploy ARGS=--yes
deploy:
	$(PYTHON) scripts/deploy.py $(ARGS)
