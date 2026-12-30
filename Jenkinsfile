pipeline {
    // Runs on any available agent
    agent any

    stages {
        stage('Prepare Workspace') {
            steps {
                // Work in the deployment folder
                dir('C:\\Deployment\\BloodBank') {
                    bat 'echo Flask > requirements.txt'
                    echo 'Requirements file generated successfully.'
                }
            }
        }
        
        stage('Build Docker Image') {
            steps {
                dir('C:\\Deployment\\BloodBank') {
                    bat 'docker build -t bloodbank-app .'
                    echo 'Docker Image built successfully.'
                }
            }
        }
        
        stage('Deploy to Container') {
            steps {
                dir('C:\\Deployment\\BloodBank') {
                    // Remove the old container so that port 5000 is free
                    catchError(buildResult: 'SUCCESS', stageResult: 'SUCCESS') {
                        bat 'docker rm -f bloodbank-container'
                    }
                    
                    // Start the new container
                    bat 'docker run -d --name bloodbank-container -p 5000:5000 bloodbank-app'
                    echo 'Blood Bank Project is LIVE on Port 5000!'
                }
            }
        }
    }
}
